// A project link's key (?p=) and single sign-on: the place to come back to goes to /sso/start, and for SAML into the stored
// sign-in request, without the key. The key stays in the tab that started the sign-in, and is put back at /sso/done.
// The app's own sso.jsx and sso-sign-in.jsx, in jsdom, and every way to sign in that leaves the page: the address each one
// sends the browser to.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { after, beforeEach, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { makeSigner } from './fixtures/sso/fake-saml-idp.mjs'
import { SOCIAL_SERVICES } from '../web/app/imports/api/common/social-signin.mjs'
import { withoutProjectKey } from '../web/app/imports/api/common/project-link-key.mjs'

const STUB = 'sso-key-stub:'
const SOURCES = {
  'meteor/meteor': `export const Meteor = { settings: { public: { sso: { enabled: true, get only() { return globalThis.__sso.only } } } }, isClient: false, userId: () => null, user: () => null, loggingIn: () => false, startup() {},
    // google-oauth and github-oauth, as far as the address goes: the state is the oauth package's own, below
    loginWithGoogle: (o) => leave('https://accounts.google.com/o/oauth2/auth', o), loginWithGithub: (o) => leave('https://github.com/login/oauth/authorize', o) }
    const leave = (to, { loginStyle, redirectUrl }) => { globalThis.__sso.sent.push(to + '?client_id=c&state=' + globalThis.__sso.stateParam(loginStyle, 'token', redirectUrl)) }`,
  'meteor/react-meteor-data': 'export const useTracker = (fn) => fn()',
  'meteor/tracker': 'export const Tracker = { Dependency: class { depend() {} changed() {} }, autorun: (fn) => { fn({ stop() {} }) } }',
  'meteor/random': "export const Random = { secret: () => 'credential' }",
  'meteor/service-configuration': "export const ServiceConfiguration = { ConfigError: Error, configurations: { findOne: ({ service }) => ({ service, clientId: 'c', loginStyle: 'redirect' }) } }",
  'meteor/oauth': `export const OAuth = { _loginStyle: (service, config, options) => options.loginStyle, _redirectUri: (service) => 'https://slate.example/_oauth/' + service,
    _stateParam: (...of) => globalThis.__sso.stateParam(...of), launchLogin: ({ loginUrl }) => { globalThis.__sso.sent.push(loginUrl) } }`,
  './guest-handover': 'export const handOverGuest = () => null; export const guestHere = () => null; export const sessionToHandOver = () => null; export const owedTokens = () => []; export const bringOwed = () => null',
  'meteor/accounts-base': `export const Accounts = { loginServicesConfigured: () => false, onLogin() {}, onLoginFailure() {}, oauth: { registerService() {}, credentialRequestCompleteHandler: (fn) => fn }, callLoginMethod: (o) => { globalThis.__sso.asked.push(o.methodArguments[0]); o.userCallback(globalThis.__sso.refuse) } }`,
  '../../api/client/offlineDevice': 'export const getOpenPage = () => null',
  '../../api/client/signOut': 'export const leavesTogether = () => false',
  '../router': `export const useSearchParams = () => [new URLSearchParams(globalThis.__sso.at.search)]; export const useNavigate = () => globalThis.__sso.navigate; export const useLocation = () => globalThis.__sso.at; export const Navigate = ({ to }) => { globalThis.__sso.gate(to); return null }`,
}
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in SOURCES && (specifier.startsWith('meteor/') || /\/sso\/sso(-sign-in)?\.jsx$|\/client\/social-signin\.js$/.test(context.parentURL || ''))) return { url: STUB + specifier, shortCircuit: true }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', shortCircuit: true, source: SOURCES[url.slice(STUB.length)] }
    return next(url, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/login', pretendToBeVisual: true })
for (const k of ['document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'MutationObserver']) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const ORIGIN = 'https://slate.example'
const state = { asked: [], went: [], refuse: null, hash: '', sent: [] }
// oauth 3.0.5's OAuth._stateParam: base64 of what the provider hands back
const stateParam = (loginStyle, credentialToken, redirectUrl) => Buffer.from(JSON.stringify({ loginStyle, credentialToken, isCordova: false, ...(loginStyle === 'redirect' && { redirectUrl: redirectUrl || window.location.href }) })).toString('base64')
globalThis.__sso = { stateParam, get sent() { return state.sent }, get asked() { return state.asked }, get refuse() { return state.refuse }, get only() { return state.only }, get at() { return state.at }, gate: (to) => state.gate(to), navigate: (to) => state.went.push(to) }
// the page's window, with an address the test can set and read
globalThis.window = new Proxy(dom.window, {
  get: (target, name) => {
    if (name === 'location') return { origin: ORIGIN, get pathname() { return state.at.pathname }, get search() { return state.at.search }, get href() { return ORIGIN + state.at.pathname + state.at.search }, get hash() { return state.hash }, assign: (to) => state.sent.push(to) }
    if (name === 'crypto') return globalThis.crypto
    const value = target[name]
    return typeof value === 'function' && !/^[A-Z]/.test(String(name)) ? value.bind(target) : value
  },
})

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { SsoDone, SsoGate, startSso } = await import('../web/app/imports/ui/sso/sso.jsx')
const { SsoSignIn } = await import('../web/app/imports/ui/sso/sso-sign-in.jsx')
const { startSocialSignIn } = await import('../web/app/imports/api/client/social-signin.js')
const { placeFromProvider } = await import('../web/app/imports/api/common/signin-place.mjs')
const { startUrl } = await import('../web/app/imports/ui/classes/school-signin.mjs')
const oidc = await import('../web/app/server/sso/oidc.mjs')
const saml = await import('../web/app/server/sso/saml.mjs')
after(() => dom.window.close())

const KEY = 'K'.repeat(24)
beforeEach(() => { dom.window.sessionStorage.clear(); Object.assign(state, { asked: [], went: [], refuse: null, hash: '', sent: [], only: false, at: { pathname: '/', search: '' }, gate() {} }) })
async function finish(next) {
  state.hash = `#${new URLSearchParams({ ticket: 't1', next })}`
  const root = createRoot(document.getElementById('root'))
  await act(async () => { root.render(React.createElement(SsoDone)) })
  await act(async () => root.unmount())
  return state.went.at(-1)
}
const sentNext = () => new URLSearchParams(state.sent.at(-1).split('?')[1]).get('next')

test('single sign-on begun at a slate opened by a project link: the server never gets the key, and the person comes back with it', async () => {
  for (const [place, without] of [[`/canvas/abc?p=${KEY}`, '/canvas/abc'], [`/projects/drive?p=${KEY}`, '/projects/drive'], [`/canvas/abc?p=${KEY}&n=n1`, '/canvas/abc?n=n1'], [`/p/${KEY}`, '/']]) {
    startSso({ connectionId: 'c1', next: place, email: 'a@x.example' })
    assert.doesNotMatch(state.sent.at(-1), new RegExp(KEY))
    assert.equal(sentNext(), without)
    assert.equal(await finish(sentNext()), place)
    assert.equal(dom.window.sessionStorage.length, 0, 'nothing is left in the tab')
  }
})

test('the key goes only to the place it was kept for, and an older one never to a later sign-in', async () => {
  startSso({ next: `/canvas/abc?p=${KEY}` })
  assert.equal(await finish('/canvas/other'), '/canvas/other')
  startSso({ next: `/canvas/abc?p=${KEY}` })
  startSso({ next: '/canvas/abc' })
  assert.equal(await finish('/canvas/abc'), '/canvas/abc')
  startSso({ next: 'https://evil.example/' })
  assert.equal(sentNext(), '/')
})

test('a server with single sign-on only: the person comes back to the place they asked for', async () => {
  const asked = []
  Object.assign(state, { only: true, at: { pathname: '/canvas/abc', search: `?p=${KEY}` }, gate: (to) => asked.push(to) })
  const root = createRoot(document.getElementById('root'))
  await act(async () => { root.render(React.createElement(SsoGate)) })
  await act(async () => root.unmount())
  assert.deepEqual(asked, ['/login?next=%2Fcanvas%2Fabc'])
  // Sign in with SSO there takes the place from that address (sso-sign-in.jsx back, kept)
  startSso({ next: '/canvas/abc', kept: true })
  assert.doesNotMatch(state.sent.at(-1), new RegExp(KEY))
  assert.equal(await finish(sentNext()), `/canvas/abc?p=${KEY}`)
})

/** The sign-in page's own parts on /login?next=<place>, and what is pressed there. */
async function onSignInPage(place, press) {
  Object.assign(state, { at: { pathname: '/login', search: `?${new URLSearchParams({ next: place })}` } })
  const root = createRoot(document.getElementById('root'))
  await act(async () => { root.render(React.createElement(SsoSignIn, { next: '/' })) })
  await press()
  await act(async () => root.unmount())
}
const click = (selector) => act(async () => { document.querySelector(selector).click() })

test('single sign-on pressed on the sign-in page, or by work email: the place in its address comes back whole', async () => {
  const byEmail = async () => {
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ connectionId: 'c1', label: 'Acme' }) })
    await click('#ssoByEmail')
    const box = document.querySelector('#ssoEmail')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(box, 'a@acme.example')
      box.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await click('[data-sso-by-email] button[type="submit"]')
    assert.equal(new URLSearchParams(state.sent.at(-1).split('?')[1]).get('c'), 'c1')
  }
  const realFetch = globalThis.fetch
  try {
    for (const press of [() => click('#ssoSignIn'), byEmail]) {
      dom.window.sessionStorage.clear()
      Object.assign(state, { only: true, sent: [], at: { pathname: '/canvas/abc', search: `?p=${KEY}` } })
      const gate = createRoot(document.getElementById('root'))
      await act(async () => { gate.render(React.createElement(SsoGate)) })
      await act(async () => gate.unmount())
      await onSignInPage('/canvas/abc', press)
      assert.equal(state.sent.length, 1)
      assert.doesNotMatch(state.sent[0], new RegExp(KEY))
      assert.equal(await finish(sentNext()), `/canvas/abc?p=${KEY}`)
    }
  } finally { globalThis.fetch = realFetch }
})

/** Whether an address carries the key in any form a reader could undo: as it is, URL-encoded (twice too), base64, deflated. */
function carries(text, depth = 0) {
  if (text.includes(KEY)) return true
  if (depth > 4) return false
  const forms = []
  try { const plain = decodeURIComponent(text); if (plain !== text) forms.push(plain) } catch { /* not URL-encoded */ }
  for (const part of text.match(/[A-Za-z0-9+/_%-]{24,}/g) || []) {
    let bytes = null
    try { bytes = Buffer.from(decodeURIComponent(part), 'base64') } catch { continue }
    forms.push(bytes.toString('latin1'))
    try { forms.push(inflateRawSync(bytes).toString('utf8')) } catch { /* not deflated */ }
  }
  return forms.some((form) => form !== text && carries(form, depth + 1))
}

test('every way to sign in that leaves the page: what it opens and stores, and the person back at the place they left', async () => {
  const place = `/canvas/abc?p=${KEY}`
  // the search finds it in each form a sign-in uses
  for (const form of [place, encodeURIComponent(encodeURIComponent(place)), stateParam('redirect', 't', ORIGIN + place), encodeURIComponent(stateParam('redirect', 't', ORIGIN + place))]) assert.ok(carries(`https://idp.example/?state=${form}`), form)

  for (const service of SOCIAL_SERVICES) {
    Object.assign(state, { sent: [], at: { pathname: '/canvas/abc', search: `?p=${KEY}` } })
    startSocialSignIn({ service, loginStyle: 'redirect' }, { next: place })
    assert.equal(state.sent.length, 1, service)
    assert.equal(carries(state.sent[0]), false, `${service} ${state.sent[0]}`)
    // the provider hands the state back, and the server sends the tab to the address in it
    const back = new URL(JSON.parse(Buffer.from(new URL(state.sent[0]).searchParams.get('state'), 'base64').toString()).redirectUrl)
    assert.equal(placeFromProvider(back.pathname + back.search, dom.window.sessionStorage), place, service)
  }

  const signer = await makeSigner()
  const store = saml.memorySamlStore()
  const connection = { _id: 'conn1', orgId: 'team1', protocol: 'saml', saml: { idpEntityId: 'https://idp.example/acme', ssoUrl: 'https://idp.example/saml', certs: [signer.cert] }, domains: [] }
  const config = { authorizationEndpoint: 'https://idp.example/authorize', clientId: 'c', redirectUri: `${ORIGIN}/sso/callback` }
  const ways = {
    oidc: async (asked) => {
      const { url, cookie } = oidc.beginSignIn({ config, key: 'k'.repeat(43), next: asked.get('next'), verifier: asked.get('verifier'), loginHint: asked.get('email') })
      assert.equal(carries(cookie), false)
      return url
    },
    saml: async (asked) => (await saml.beginSamlSignIn({ connection, origin: ORIGIN, store, next: asked.get('next'), verifier: asked.get('verifier') })).url,
  }
  for (const [way, begin] of Object.entries(ways)) {
    state.sent = []
    startSso({ connectionId: 'conn1', next: place, email: 'a@acme.example' })
    assert.match(state.sent[0], /^\/sso\/start\?/)
    assert.equal(carries(state.sent[0]), false, way)
    const asked = new URLSearchParams(state.sent[0].split('?')[1])
    const leaving = await begin(asked)
    assert.match(leaving, /^https:\/\/idp\.example\//)
    assert.equal(carries(leaving), false, `${way} ${leaving}`)
    assert.equal(await finish(asked.get('next')), place, way)
  }
  const kept = [...store.items.values()].map((row) => row.value)
  assert.ok(kept.some((row) => row.includes('/canvas/abc')), 'the stored SAML request was looked at')
  assert.equal(kept.some((row) => carries(row)), false)

  // Clever and ClassLink start on the sign-in page and name no page of the person's
  for (const provider of ['clever', 'classlink']) assert.equal(carries(startUrl(provider, 'v'.repeat(43), '/classes')), false)
})

test('an address without its key: only ?p= goes', () => {
  assert.equal(withoutProjectKey(`/canvas/a?x=1&p=${KEY}&page=2#n`), '/canvas/a?x=1&page=2#n')
  assert.equal(withoutProjectKey(`/canvas/a?p=${KEY}#n`), '/canvas/a#n')
  for (const same of ['/', '/plans', '/canvas/a?page=2', '/projects', undefined]) assert.equal(withoutProjectKey(same), same)
})
