// Sign in and our mark over the start page's question (owner, 2027-01-01: a visitor of /new found no way to sign in). In the served
// page before any script, in the app in the same place with the same words, and nothing typed there is lost by signing in.
//   node --test scripts/start-sign-in.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { newShellHtml } from '../web/app/server/first-load/new-shell.mjs'
import { MARK, asStartPage, SIGN_IN_WORDS, START_TOP, forgetForAnother, forgetSignInWords, keepSignInWords, signInHref, signInWords, signInWordsHere, theirToo } from '../web/app/imports/api/common/start-top.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn, rememberedAt, signupPath, withTypedWords } from '../web/app/imports/api/common/login-return.mjs'
import { NEW_ACCOUNT_PLACE, signupReturn } from '../web/app/imports/ui/pages/signup-return.mjs'
import { creationRoute, markStartSave } from '../web/app/imports/api/common/first-slate-route.mjs'
import { savingFromStart } from '../web/app/imports/api/client/start-arrival.mjs'
import { forgetAtSessionEnd, forgetWordsHere } from '../web/app/imports/api/common/clear-browser-storage.mjs'
import { readShell, samePlace, shellBox } from '../web/app/imports/ui/pages/shellHandover.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

/** The served page, its scripts run (or not). */
function open({ door = true, query = {}, search = '', scripts = true } = {}) {
  const html = newShellHtml({ door, query })
  const win = new JSDOM('<!doctype html><html><body><div id="react-target"></div></body></html>', { url: 'http://localhost/new' + search, runScripts: 'outside-only', pretendToBeVisual: true }).window, doc = win.document
  doc.body.insertAdjacentHTML('beforeend', html.replace(/<script>[\s\S]*?<\/script>/g, ''))
  if (scripts) for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) win.eval(code)
  const el = doc.getElementById('sb-new'), q = (s) => el.querySelector(s), gone = []
  doc.addEventListener('click', (e) => { if (!e.defaultPrevented) gone.push(e.target.closest('a')?.getAttribute('href')); e.preventDefault() })
  return { win, doc, el, q, gone, press: (s) => q(s).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })), enter: (words) => { q('input').value = words; q('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) } }
}

for (const door of [true, false]) {
  test(`served, ${door ? 'What should we make?' : 'the page of jobs'}: our mark and Sign in are plain links over the question, before any script`, () => {
    const page = open({ door, scripts: false }), links = [...page.el.querySelectorAll('.sb-new-top a')]
    assert.deepEqual(links.map((a) => [a.textContent, a.getAttribute('href')]), [[START_TOP.brand, 'https://slatebox.com/'], ['Sign in', '/login']])
    assert.ok(links[1].compareDocumentPosition(page.q('h1')) & 4, 'over the question, and first for the keyboard')
    assert.equal(page.q('.sb-new-top path').getAttribute('d'), MARK.path)
    assert.match(newShellHtml({ door }), /\.sb-new-top a\{[^}]*min-height:44px/)
  })
}

test('the arrival tags go along, and nothing else of the address', () => {
  const href = (query) => open({ query, scripts: false }).q('[data-new-top=sign-in]').getAttribute('href')
  assert.equal(href({ ref: 'slatebox.com', utm_source: 'x y', make: 'flyer', say: 'hello' }), '/login?ref=slatebox.com&utm_source=x+y')
  assert.equal(href({ ref: '"><script>' }), '/login?ref=%22%3E%3Cscript%3E')
  assert.equal(signInHref('?ref=a&utm_medium=b&x=1'), '/login?ref=a&utm_medium=b')
  // and with them a person who signs in, and had typed nothing, comes to their own slates
  for (const search of ['', 'ref=a&utm_medium=b']) assert.equal(loginDestination(new URLSearchParams(search)), '/')
})

test('the press on the served page goes to the sign-in page, and what was written and sent there is kept', () => {
  const page = open()
  page.q('input').value = 'A flyer for the open day'
  page.press('[data-new-top=sign-in]')
  assert.deepEqual(page.gone, ['/login'], 'a link like any other')
  assert.equal(signInWords(page.win.localStorage, page.win.sessionStorage), 'A flyer for the open day')
  const sent = open()
  sent.enter('A flyer for the open day')
  sent.q('input').value = 'and a poster'
  sent.press('[data-new-top=sign-in]')
  assert.equal(signInWords(sent.win.localStorage, sent.win.sessionStorage), 'A flyer for the open day and a poster')
  const empty = open()
  empty.press('[data-new-top=sign-in]')
  assert.equal(empty.win.localStorage.getItem(SIGN_IN_WORDS), null)
})

test('signing in leads back to the start page when words wait there, and only from the plain sign-in page', () => {
  const to = (search, words) => loginDestination(withTypedWords(new URLSearchParams(search), words))
  assert.deepEqual([to('', 'A menu'), to('ref=a&utm_medium=b', 'A menu'), to('', ''), to('ref=a', '')], ['/new', '/new', '/', '/'])
  // somebody sent here for something else goes on to that
  for (const search of ['slate=abc', 'to=profile', 'oauth=' + 'a'.repeat(32), 'pay=business']) assert.equal(to(search, 'A menu'), to(search, ''), search)
  // a new account goes there too, and a sign-in link, which opens a tab of its own
  assert.equal(signupPath(withTypedWords(new URLSearchParams('ref=a'), 'A menu')), '/signup?ref=a&to=start')
  const held = new Map(), storage = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: (k) => held.delete(k) }
  // always the start page, never an empty slate, whatever became of the words by then; what it remembers for a mail is that too
  assert.deepEqual(['/new', '/', '/profile'].map(asStartPage), ['/new?again=1', '/', '/profile'])
  assert.equal(creationRoute({ member: true, profileStart: { job: 'ship', v: 1 }, search: '?again=1' }), 'first')
  for (const place of ['/new', '/new?again=1']) { rememberLoginReturn(storage, place, 1000); assert.deepEqual([rememberedAt(storage), recalledLoginReturn(storage, 2000, {})], [1000, place]) }
  rememberLoginReturn(storage, '/new?again=1&x=1', 1000)
  assert.deepEqual([recalledLoginReturn(storage, 2000, {}), Number.isNaN(rememberedAt(storage))], ['/', true])
  const login = read('imports/ui/pages/Login.jsx')
  assert.match(login, /const \[waiting\] = React\.useState\(\(\) => signInWordsHere\(globalThis\.localStorage, globalThis\.sessionStorage\)\)/)
  assert.match(login, /const asked = !waiting && savingFromStart\(\) \? loginDestination\(query\) : asStartPage\(loginDestination\(query\)\)/)
  assert.match(login, /const query = React\.useMemo\(\(\) => withTypedWords\(search, waiting\), \[search, waiting\]\)/)
})

const place = () => { const held = new Map(); return { held, getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: (k) => held.delete(k) } }
test('kept for half an hour, on this device, once', () => {
  const storage = place(), tab = place()
  keepSignInWords(storage, tab, 'A menu', 1000)
  assert.deepEqual([signInWords(storage, tab, 1000 + 29 * 60000), signInWords(storage, tab, 1000 + 31 * 60000)], ['A menu', ''])
  forgetSignInWords(storage, tab)
  assert.equal(signInWords(storage, tab, 1000), '')
  assert.equal(storage.held.size + tab.held.size, 0)
  keepSignInWords(storage, tab, '  ')
  assert.equal(storage.held.size, 0)
  for (const bad of ['{', 'null', '{"text":5,"at":1}', '{"text":"A menu"}', '{"text":"A menu","at":1}']) { storage.held.set(SIGN_IN_WORDS, bad); assert.equal(signInWords(storage, tab, 2), '', bad) }
  const none = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  keepSignInWords(none, none, 'x'); forgetSignInWords(none, none)
  assert.deepEqual([signInWords(none, none), signInWordsHere(none, none), theirToo(none, none, 1, '/new')], ['', '', '/new?again=1'])
  // the start page reads them where it reads the words of a page that started over, and forgets them with those
  const wait = read('imports/api/client/startWait.js')
  assert.match(wait, /keptShellWords = .*signInWords\(window\.localStorage, window\.sessionStorage\)/)
  assert.match(wait, /forgetShellWords = .*forgetSignInWords\(window\.localStorage, window\.sessionStorage\)/)
})

test('typed words come back once, in the tab of their sign-in or from its mail', () => {
  const storage = place(), tab = place(), other = place(), now = Date.now()
  keepSignInWords(storage, tab, 'A menu', now)
  // another tab: an empty box, and its sign-in page clears them
  assert.equal(signInWords(storage, other, now), '')
  assert.equal(signInWordsHere(storage, other, now), '')
  assert.deepEqual([storage.held.size, signInWords(storage, tab, now)], [0, ''])
  // the tab of the sign-in: kept through its page
  keepSignInWords(storage, tab, 'A menu', now)
  assert.equal(signInWordsHere(storage, tab, now), 'A menu')
  // its mail opens a new tab: with them where it leads to the start page
  assert.deepEqual([theirToo(storage, other, now + 1, '/'), signInWords(storage, other, now)], ['/', ''])
  // (words younger than the mail are of a later sign-in)
  for (const at of [now - 1, NaN]) assert.deepEqual([theirToo(storage, other, at, '/new'), signInWords(storage, other, now)], ['/new?again=1', ''])
  assert.deepEqual([theirToo(storage, other, now + 1, '/new'), signInWords(storage, other, now)], ['/new?again=1', 'A menu'])
  // cleared at Sign out, at the end of a session and with a change of account; not as a guest or a visitor gets theirs
  const local = { ...storage, get length() { return storage.held.size }, key: (i) => [...storage.held.keys()][i] }
  for (const clear of [() => forgetWordsHere({ local, userId: 'a', everyone: true }), () => forgetAtSessionEnd({ local }), () => forgetForAnother(storage, tab, 'a', 'b')]) {
    keepSignInWords(storage, tab, 'A menu', now)
    for (const before of [null, 'b']) { forgetForAnother(storage, tab, before, 'b'); assert.equal(signInWords(storage, tab, now), 'A menu') }
    clear()
    assert.deepEqual([tab, other].map((one) => signInWords(storage, one, now)), ['', ''])
  }
  assert.match(read('imports/api/client/signOut.js'), /forgetForAnother\(storage\(\), tabStorage\(\), memberId \|\| storedMember\(storage\(\)\), user\._id\); memberId = user\._id/)
  // the served page marks its own tab, and the pages of a sign-in look there
  const page = open(), next = open()
  page.q('input').value = 'A menu'; page.press('[data-new-top=sign-in]')
  assert.equal(String(JSON.parse(page.win.localStorage.getItem(SIGN_IN_WORDS)).at), page.win.sessionStorage.getItem(SIGN_IN_WORDS))
  assert.equal(signInWords(page.win.localStorage, next.win.sessionStorage), '')
  for (const file of ['ConfirmAddress', 'ResetPassword']) assert.match(read(`imports/ui/pages/${file}.jsx`), /theirToo\(\w+\.localStorage, \w+\.sessionStorage, rememberedAt\(\w+\.localStorage\), recalledLoginReturn\(/, file)
  assert.match(read('imports/ui/pages/SignUp.jsx'), /signInWordsHere\(window\.localStorage, window\.sessionStorage\)/)
})

test('signed in with words waiting: the start page opens, also where designs are off and for somebody with slates', () => {
  const to = (more) => creationRoute({ member: true, profileStart: { job: 'ship', v: 1 }, ...more })
  assert.deepEqual([to({}), to({ typed: true }), to({ typed: true, search: '?projectId=p1' }), to({ typed: true, search: '?empty=1' })], ['blank', 'first', 'blank', 'blank'])
  assert.equal(creationRoute({ member: false, stored: '{"job":"ship"}', typed: true }), 'first')
  // a new account too, where a guest already has a slate: what they typed is first, and the mark of the save goes with it; without words, their slate as ever
  assert.deepEqual([to({ startSave: true }), to({ startSave: true, typed: true })], ['saved', 'first'])
  // Save your work with an address that has an account: the sign-in page leaves that road to /new, unless words wait; nobody else is led to /new by it
  const store = new Map(), tab = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  assert.equal(savingFromStart({ sessionStorage: tab }), false)
  markStartSave(tab)
  assert.equal(savingFromStart({ sessionStorage: tab }), true)
  const signUp = read('imports/ui/pages/SignUp.jsx')
  assert.match(signUp, /if \(!back\) \{ try \{ markStartSave/)
  assert.match(read('imports/api/client/startWait.js'), /forgetShellWords = [^\n]*if \(signInWords\(window\.localStorage, window\.sessionStorage\)\) forgetStartSave\(window\.sessionStorage\); forgetSignInWords/)
  // and from the served sign-in page, whose Create an account is a plain link in this tab
  assert.equal(signupReturn(new URLSearchParams()) ?? NEW_ACCOUNT_PLACE, '/new')
  assert.match(read('client/main.jsx'), /typed: signInWords\(window\.localStorage, window\.sessionStorage\) !== ''/)
})

test('the keyboard stays on the link it was on when the app takes over', () => {
  const page = open()
  page.q('[data-new-top=sign-in]').focus()
  const seen = readShell(shellBox(page.doc), page.doc)
  assert.deepEqual(seen.at, { top: 'sign-in' })
  page.doc.getElementById('react-target').innerHTML = '<a href="/login" data-start-top="sign-in">Sign in</a>'
  samePlace(seen, { doc: page.doc, win: page.win })
  assert.equal(page.doc.activeElement.getAttribute('data-start-top'), 'sign-in')
})

test('the app draws the same two, and keeps the words as it is pressed', async () => {
  const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new?ref=hn', pretendToBeVisual: true }).window
  for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const React = (await import('app:react')).default, { createRoot } = await import('app:react-dom/client'), { MemoryRouter } = await import('app:react-router')
  const { StartMark, StartSignIn } = await import('../web/app/imports/ui/components/start/StartTop.jsx')
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), h = React.createElement
  await React.act(async () => { root.render(h(MemoryRouter, null, h(StartMark), h(StartSignIn, { search: '?ref=hn', words: () => 'A menu' }))) })
  assert.deepEqual([...host.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]), [['Slatebox', 'https://slatebox.com/'], ['Sign in', '/login?ref=hn']])
  assert.equal(host.querySelector('path').getAttribute('d'), MARK.path)
  await React.act(async () => { host.querySelector('[data-start-top="sign-in"]').click() })
  assert.equal(signInWords(localStorage, sessionStorage), 'A menu')
  await React.act(async () => root.unmount())
})

test('a visitor and a guest have them on both start pages, a member neither, nor anybody whose account is still on its way', () => {
  const page = read('imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /const signsIn = useTracker\(\(\) => \['none', 'guest'\]\.includes\(accountKind\(/)
  assert.match(page, /const mark = signsIn && <StartMark \/>, signIn = signsIn && <StartSignIn [^\n]*words=\{\(\) => text\} \/>/)
  assert.equal(page.match(/\{mark\}/g).length, 2)
  assert.equal(page.match(/\{signIn\}/g).length, 2)
})
