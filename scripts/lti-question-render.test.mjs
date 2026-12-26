// The page of a launch that waits (LtiRejoin in web/app/imports/ui/lti/lti.jsx), rendered under jsdom with the real sign-out
// (api/client/signOut.js) and the real clearing: "Is this your first time here?" stands on a page where nobody is signed in.
// Whoever was signed in keeps their words in this browser until somebody says they are new here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/lti-question-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/lti/rejoin', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'MutationObserver']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

// who is signed in here, what waits to be saved, what the server says of the launch, and what happened, in order
const here = globalThis.__ltiQuestion = { id: null, resumes: null, waits: [], look: null, answer: null, did: [], onLogout: [], went: null }
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => here.id, user: () => null, subscribe: () => ({ ready: () => true }), call: async () => null }
const stand = (source) => ({ url: `data:text/javascript,${encodeURIComponent(`const here = globalThis.__ltiQuestion; ${source}`)}`, shortCircuit: true })
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'meteor/meteor') return stand(`export const Meteor = { isClient: true, settings: { public: {} }, startup: (fn) => fn(), userId: () => here.id, loggingIn: () => here.resumes !== null,
    user: () => (here.id ? { _id: here.id, isAnonymous: false } : null), status: () => ({ connected: true }), callAsync: async () => null,
    logout: (done) => { here.did.push('out ' + here.id); for (const fn of here.onLogout) fn(); here.id = null; localStorage.removeItem('Meteor.userId'); localStorage.removeItem('Meteor.loginToken'); done?.() } }`)
  if (specifier === 'meteor/accounts-base') return stand("export const Accounts = { _storedLoginToken: () => localStorage.getItem('Meteor.loginToken'), onLogin() {}, onLogout: (fn) => { here.onLogout.push(fn) }, makeClientLoggedOut: async () => {}, callLoginMethod: ({ methodArguments, userCallback }) => { here.did.push('in ' + methodArguments[0].ltiTicket); userCallback() } }")
  if (specifier === 'meteor/tracker') return stand('export const Tracker = { autorun: (fn) => { fn(); return { stop() {} } } }')
  if (/\/offlineDevice$/.test(specifier)) return stand(`export const deviceSlates = { waitingFor: async (id) => here.waits.filter((one) => one.startsWith(id)), forgetPerson: async (id) => { here.did.push('unsaved of ' + id + ' deleted') } }
    export const deviceUserId = () => here.id; export const getOpenPage = () => null; export const ownNames = { keepOnlyFor() {} }
    export const askIfGone = () => {}, endSession = () => {}, forgetNames = () => {}, stopKeeping = () => {}, sweepCopies = () => {}; export const forgetDevice = async () => {}`)
  if (/\/offlineCanvas$/.test(specifier)) return stand("export const sendAllKept = async () => { here.did.push('saved ' + here.waits.join()); if (here.saves === 'never') return new Promise(() => {}); here.waits = [] }")
  if (/\/guest-handover$/.test(specifier)) return stand('export const bringOwed = async () => {}; export const owedTokens = () => []')
  if (/\/ui\/common\/confirm$/.test(specifier)) return stand("export default { show: async () => { here.did.push('asked'); return false } }")
  if (/\/router$/.test(specifier)) return stand('export const useLocation = () => ({}); export const useNavigationType = () => null; const go = (to) => { here.went = to }; export const useNavigate = () => go; export const useParams = () => ({})')
  return next(specifier, context)
} })
globalThis.fetch = async (path, { method, body }) => {
  assert.equal(path, '/lti/again')
  const said = method === 'POST' ? here.answer(body.get('answer')) : here.look
  return { ok: !said.error, json: async () => said }
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { LtiRejoin } = await import('../web/app/imports/ui/lti/lti.jsx')
const { keepDraft, readDraft } = await import('../web/app/imports/ui/components/comment-drafts.mjs')
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const settle = (ms = 60) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })

const TURNS = '[{"role":"user","content":"plan the launch"}]'
const DRAFT = 'slatebox:comment-draft:ada:s1:n1'
const talks = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => /native-chat|workshop-studio|startTalk/.test(key)).sort()
const HERS = ['slatebox-workshop-studio:ada:s2', 'slatebox:native-chat:ada:s1']
const ALL = ['slatebox-workshop-studio:ada:s2', 'slatebox.startTalk.s9', 'slatebox:native-chat:ada:s1', 'slatebox:native-chat:ben:s1']
let close = async () => {}
afterEach(async () => { await close(); close = async () => {} })

/** A page that opens: `kept` false on a browser as the page before left it. */
async function opened({ id = 'ada', fresh = true, ...more } = {}) {
  await close()
  Object.assign(here, { id, resumes: null, did: [], went: null, saves: null, look: { school: 'Oak School', named: true }, answer: () => ({ ticket: 'tom', verifier: 'v', next: '/lti/class/c1' }), ...more })
  if (fresh) {
    localStorage.clear(); sessionStorage.clear()
    for (const key of ALL) localStorage.setItem(key, TURNS)
    keepDraft(DRAFT, 'a comment not posted yet')
  }
  if (id) { localStorage.setItem('Meteor.userId', id); localStorage.setItem('Meteor.loginToken', `token-${id}`) }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  close = async () => { await act(async () => root.unmount()); host.remove() }
  // (who is signed in at the first moment the question stands)
  const seen = []
  const watch = new win.MutationObserver(() => { if (host.querySelector('[data-lti-rejoin="named"]')) seen.push(here.id) })
  watch.observe(host, { childList: true, subtree: true, attributes: true })
  await act(async () => { root.render(React.createElement(LtiRejoin)) })
  await settle()
  return {
    seen,
    kind: () => host.querySelector('[data-lti-rejoin]')?.getAttribute('data-lti-rejoin') ?? null,
    text: () => host.textContent,
    press: async (what) => { await act(async () => { host.querySelector(`[${what}]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true })) }); await settle() },
  }
}

test('nobody is signed in while the question stands; whoever was keeps their words, and nobody is asked about them', async () => {
  const page = await opened()
  assert.equal(page.kind(), 'named')
  assert.ok(page.seen.length && page.seen.every((id) => id === null), `signed in as the question came: ${page.seen}`)
  assert.deepEqual(here.did, ['out ada'])
  assert.deepEqual(talks(), ALL)
  assert.equal(readDraft(DRAFT), 'a comment not posted yet')
  assert.equal(localStorage.getItem('slatebox:left:ada'), null, 'it was no Sign out of theirs')
})

test('what is not saved yet is saved first; what cannot be saved in a few seconds stays for that person', async () => {
  await opened({ waits: ['ada s1'] })
  assert.deepEqual(here.did, ['saved ada s1', 'out ada'])
  const slow = await opened({ waits: ['ada s1'], saves: 'never' })
  assert.notEqual(slow.kind(), 'named', 'the question waits meanwhile')
  assert.match(slow.text(), /Opening Slatebox/)
  await settle(4200)
  assert.deepEqual([slow.kind(), here.did, here.waits], ['named', ['saved ada s1', 'out ada'], ['ada s1']])
  await slow.press('data-lti-new')
  assert.deepEqual([here.waits, here.did.filter((one) => /deleted/.test(one))], [['ada s1'], []], 'nor does somebody new delete it')
})

test('somebody new: the words of whoever was here before go, also when the page was opened again meanwhile; nobody else\'s do', async () => {
  for (const again of [false, true]) {
    let page = await opened() // eslint-disable-line no-await-in-loop
    // (the page once more, in the same browser: nobody is signed in any more)
    if (again) page = await opened({ id: null, fresh: false }) // eslint-disable-line no-await-in-loop
    assert.deepEqual(talks(), ALL)
    await page.press('data-lti-new') // eslint-disable-line no-await-in-loop
    assert.deepEqual([here.did.at(-1), here.went], ['in tom', '/lti/class/c1'])
    assert.deepEqual(talks(), ['slatebox:native-chat:ben:s1'])
    assert.equal(readDraft(DRAFT), '')
  }
})

test('the answer does not count (an administrator said it is the same person): nothing goes', async () => {
  const page = await opened({ answer: () => ({ error: 'Open it again from your LMS.' }) })
  await page.press('data-lti-new')
  assert.match(page.text(), /Open it again from your LMS\./)
  assert.deepEqual([talks(), here.did], [ALL, ['out ada']])
  const late = await opened({ answer: () => ({ gone: true }) })
  await late.press('data-lti-new')
  assert.deepEqual([late.kind(), talks()], ['gone', ALL])
})

test('nobody was signed in: the question at once, nobody is signed out', async () => {
  const page = await opened({ id: null })
  assert.deepEqual([page.kind(), here.did], ['named', []])
  await page.press('data-lti-new')
  assert.deepEqual([here.did, talks().filter((key) => HERS.includes(key))], [['in tom'], HERS], 'nobody can say whose they are: they stay under their name')
})

test('the other launch that waits asks the person signed in here, and leaves them signed in', async () => {
  const page = await opened({ look: { school: 'Oak School', signedIn: true, earlier: false, other: false } })
  assert.deepEqual([page.kind(), here.id, here.did], ['join', 'ada', []])
  assert.deepEqual(talks(), ALL)
})
