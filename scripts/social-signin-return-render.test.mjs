// How a sign-in with Google, GitHub or Microsoft ends on a page that shows no sign-in button (2026-12-30: the buttons left
// every page's first load, its listener did not). The app's own SocialSignInReturn.jsx and social-signin.js in jsdom, over
// Meteor's order of a login: back from a provider, the login can end before the page has drawn anything. The buttons' module
// is refused here, so a page that reached it would fail.
// Run: node --import ./scripts/one-engine.mjs --test scripts/social-signin-return-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { after, beforeEach, test } from 'node:test'
import { pathToFileURL } from 'node:url'

const STUB = 'return-stub:'
const SOURCES = {
  'meteor/meteor': `export const Meteor = { settings: { public: {} }, isClient: true, userId: () => globalThis.__back.user?._id ?? null, user: () => globalThis.__back.user, loggingIn: () => false, startup() {} }`,
  'meteor/react-meteor-data': 'export const useTracker = (fn) => fn()',
  'meteor/tracker': 'export const Tracker = { Dependency: class { depend() {} changed() {} }, autorun: (fn) => { fn({ stop() {} }) } }',
  'meteor/random': "export const Random = { secret: () => 'credential' }",
  'meteor/service-configuration': 'export const ServiceConfiguration = { ConfigError: Error, configurations: { findOne: () => null } }',
  'meteor/oauth': 'export const OAuth = {}',
  'meteor/accounts-base': 'export const Accounts = { loginServicesConfigured: () => false, onLogin: (fn) => globalThis.__back.logins.push(fn), onLoginFailure: (fn) => globalThis.__back.failures.push(fn), oauth: { registerService() {} } }',
  './guest-handover': 'export const handOverGuest = async (token) => { globalThis.__back.handed.push(token); return null }; export const guestHere = () => null; export const sessionToHandOver = () => null; export const owedTokens = () => []; export const bringOwed = async () => null',
  '../router': 'export const useNavigate = () => globalThis.__back.navigate',
}
registerHooks({
  resolve(specifier, context, next) {
    if (/\/social\/SocialSignIn(\.jsx)?$/.test(specifier)) throw new Error('the sign-in buttons are asked for by ' + context.parentURL)
    if (specifier in SOURCES && (specifier.startsWith('meteor/') || /\/social\/SocialSignInReturn\.jsx|\/client\/social-signin\.js/.test(context.parentURL || ''))) return { url: STUB + specifier, shortCircuit: true }
    const found = next(specifier, context), page = /[?&]page=\d+/.exec(context.parentURL ?? '')?.[0]
    // every page gets the listener and the hooks afresh, as a browser's does
    return page && /\/client\/social-signin\.js$/.test(found.url) ? { ...found, url: found.url + page.replace('&', '?') } : found
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', shortCircuit: true, source: SOURCES[url.slice(STUB.length)] }
    return next(url.replace(/[?&]page=\d+$/, ''), context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://slate.example/library', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { globalMessage, registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
after(() => dom.window.close())

const MEMBER = { _id: 'm1', isAnonymous: false }
let back, pages = 0
beforeEach(() => {
  dom.window.sessionStorage.clear()
  back = globalThis.__back = { user: null, logins: [], failures: [], handed: [], went: [], navigate: (to) => back.went.push(to) }
})
/** What the page before left in this tab, letter for letter as the releases before this one write it. */
const begun = (service, next) => dom.window.sessionStorage.setItem('slatebox.socialSignIn', JSON.stringify({ service, guestToken: 'guest-1', guest: true, next, at: Date.now() }))
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 5) }) })
/** The page's first load: its hooks are there. draw() mounts what main.jsx mounts. */
async function open(t) {
  pages += 1
  const { default: SocialSignInReturn } = await import(`../web/app/imports/ui/social/SocialSignInReturn.jsx?page=${pages}`)
  const store = createStore(), host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  return { store, said: () => store.get(globalMessage), draw: async () => { await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(SocialSignInReturn))) }); await settle() } }
}
const login = async (type) => { back.user = MEMBER; for (const hook of back.logins) hook({ type }); await settle() }
const refused = async (error) => { for (const hook of back.failures) hook({ error }); await settle() }

for (const [service, name] of [['google', 'Google'], ['github', 'GitHub'], ['microsoft', 'Microsoft']]) {
  test(`back from ${name}, begun on a page of the release before: the login ends before the page draws, and the person goes on`, async (t) => {
    begun(service, '/canvas/abc')
    const page = await open(t)
    assert.equal(back.logins.length, 1, 'the hook is there with the first load')
    await login(service)
    assert.deepEqual(back.went, [], 'nothing is drawn yet')
    await page.draw()
    assert.deepEqual(back.went, ['/canvas/abc'])
    assert.deepEqual(back.handed, ['guest-1'], "the guest's slates come along")
    assert.equal(dom.window.sessionStorage.length, 0, 'taken once')
  })

  test(`${name} in a window of its own, over a page that is drawn: the save dialog closes and the person stays`, async (t) => {
    const page = await open(t)
    await page.draw()
    begun(service, '/library')
    page.store.set(registrationDetails, { registrationOpen: true, registrationMessage: 'Save your work' })
    await login(service)
    assert.equal(page.store.get(registrationDetails).registrationOpen, false)
    assert.deepEqual(back.went, [], 'already where they were headed')
  })

  test(`${name} says no: the page says why, also when the answer was there before it drew`, async (t) => {
    begun(service, '/canvas/abc')
    const page = await open(t)
    await refused({ message: 'boom' })
    await page.draw()
    assert.equal(page.said().text, `Signing in with ${name} did not work. Try again, or sign in another way.`)
    assert.equal(page.said().severity, 'error')
    assert.deepEqual(back.went, [])
  })
}

test('a company sign-in, a password or a session taken up again is none of these: nothing is said and nobody is moved', async (t) => {
  const page = await open(t)
  await page.draw()
  const before = page.said()
  for (const type of ['sso', 'password', 'resume']) await login(type)
  assert.deepEqual(back.went, [])
  assert.deepEqual(page.said(), before)
})
