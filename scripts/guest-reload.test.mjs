// A guest signs in, and the page is reloaded or closed before their slates came over (2026-12-24, seen on a slow line): the
// next page knew only the account, and the slates stayed behind for good. What is owed is now kept in this browser until the
// server says it is done, for the account that took over from that guest and for no one else. Where nobody can say whose it is,
// nothing moves and nothing is said, and the guest stays written down for 30 days or until a Sign out.
// The real page code (social-signin.js, guest-handover.js, signOut.js) on pages that can be left at any moment, over Meteor's own
// order of a login (accounts_client.js callLoginMethod): the new session is stored first, the hooks run when the account is here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/guest-reload.test.mjs
import { unsavedSince } from '../web/app/imports/api/common/unsaved-here.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import { handOverGuest as bring } from '../web/app/imports/api/common/guest-handover.mjs'
import { owe, owedTo } from '../web/app/imports/api/common/guest-owed.mjs'
import { SOCIAL_START_KEY } from '../web/app/imports/api/common/social-signin.mjs'

// every page gets the client's modules afresh, as a browser's does
registerHooks({ resolve(specifier, context, next) {
  const found = next(specifier, context), page = /[?&]page=\d+/.exec(context.parentURL ?? '')?.[0]
  return page && found.url.includes('/web/app/imports/api/client/') && !found.url.includes('page=') ? { ...found, url: found.url + page.replace('&', '?') } : found
} })

const store = () => { const kept = new Map(); return { get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)) }, removeItem: (k) => { kept.delete(k) } } }
// the browser's locks: one holder at a time, and a page that is gone holds none
const locks = { held: [], async request(name, options, run = options) {
  if (locks.asleep) throw new DOMException('signal timed out', 'TimeoutError') // (a sleeping tab has it: what the limit says)
  const mine = { of: page, done: null }, before = locks.held.filter((one) => one.of === page)
  mine.done = Promise.all(before.map((one) => one.done)).then(() => run())
  locks.held.push(mine)
  const free = () => { locks.held = locks.held.filter((one) => one !== mine) }
  mine.done.then(free, free)
  return mine.done
} }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } })
const settle = () => new Promise((resolve) => { setTimeout(resolve, 10) })
const HAND = CONSTANTS.methods.users.handOverGuest

// ---- the server
let users, slates, calls, broken
const server = async (memberId, token, guestId) => {
  calls.push(memberId)
  if (broken) throw new Error('down')
  return bring({
    hashToken: (t) => t, findMember: async (id) => users[id] ?? null,
    findGuest: async (t) => Object.values(users).find((u) => u.isAnonymous && u.tokens.includes(t)) ?? null,
    findHandedOver: async (id, to) => (users[id]?.isAnonymous && users[id].handedOverTo === to ? { _id: id } : null),
    moves: [{ name: 'slates', move: async (from, to) => slates.filter((s) => s.userId === from).map((s) => { s.userId = to }).length }],
    endGuestSession: async (id, to) => { Object.assign(users[id], { tokens: [], handedOverTo: to }) },
  }, { memberId, guestToken: token, guestId })
}

// ---- the browser: its storage outlives a page
let browser, page, pages = 0
const fresh = () => {
  users = { g1: { _id: 'g1', isAnonymous: true, tokens: ['guest-1'] }, g2: { _id: 'g2', isAnonymous: true, tokens: ['guest-2'] }, m1: { _id: 'm1', isAnonymous: false, tokens: [] }, m2: { _id: 'm2', isAnonymous: false, tokens: [] } }
  slates = [{ _id: 's1', userId: 'g1' }, { _id: 's2', userId: 'g2' }, { _id: 's3', userId: 'other' }]
  calls = []; broken = false
  browser = { local: store(), waiting: [] }
}
const session = (id, token) => { browser.local.setItem('Meteor.userId', id); browser.local.setItem('Meteor.loginToken', token) }
const owedHere = (id) => owedTo(browser.local, id)
const written = () => Array.from({ length: browser.local.length }, (_, i) => browser.local.key(i)).filter((key) => key.startsWith('slatebox:guest-owed:')).map((key) => JSON.parse(browser.local.getItem(key)))
const owner = (id) => slates.find((s) => s._id === id).userId
const live = (of, fn) => (...given) => (page === of ? fn(...given) : new Promise(() => {}))

const Meteor = {
  user: () => page.user, userId: () => page.user?._id ?? page.id, loggingIn: () => false, status: () => ({ connected: !page.offline }), settings: {}, startup: (fn) => fn(),
  loginWithGoogle() {}, logout: (done) => { page.user = null; page.id = null; done?.() },
  callAsync: (name, ...given) => {
    const from = page
    if (name !== HAND || from.offline) return new Promise(() => {})
    if (from.leaveBefore) return new Promise(() => {})
    if (from.hold) return from.hold.then(() => { from.hold = null; return Meteor.callAsync(name, ...given) })
    return server(from.user._id, ...given).then((answer) => (page === from && !from.answerLost ? answer : new Promise(() => {})))
  },
}
const Accounts = {
  loginServicesConfigured: () => false, onLoginFailure() {}, onLogin: (fn) => page.hooks.push(fn), onLogout() {},
  _storedLoginToken: () => browser.local.getItem('Meteor.loginToken'), _storedUserId: () => browser.local.getItem('Meteor.userId'),
}
const callLoginMethod = async function callLoginMethod({ result, validateResult, userCallback, stopAfterStore, error }) {
  const from = page
  if (error) { userCallback?.(error); return }
  if (result.id !== from.user?._id) from.user = null // (the account's data is here already, the guest's is gone)
  validateResult?.(result)
  session(result.id, result.token)
  from.id = result.id
  if (stopAfterStore) return
  await null
  if (page !== from) return
  from.user = users[result.id]
  for (const run of [...from.running]) run()
  for (const hook of from.hooks) hook({ id: result.id, type: result.type })
}
meteor.mock('meteor/meteor', { Meteor })
meteor.mock('meteor/accounts-base', { Accounts })
meteor.mock('meteor/tracker', { Tracker: { nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} }, autorun: (fn) => { const { running } = page; const c = { stop() { running.delete(run) } }; const run = () => fn(c); running.add(run); run(); return c } } })
meteor.mock('meteor/service-configuration', { ServiceConfiguration: { configurations: { findOne: () => null } } })
meteor.mock('imports/api/client/microsoft-signin', {})
meteor.mock('imports/api/client/offlineCanvas', { sendAllKept: async () => {} })
meteor.mock('imports/ui/router', { useLocation() {}, useNavigationType() {} })
meteor.mock('imports/ui/components/comment-drafts', { forgetDrafts() {} })
meteor.mock('imports/ui/common/muiThemes', { default: {} })
meteor.mock('imports/ui/common/confirm', { default: { show: async ({ message }) => { page.asked.push(message); return page.answer } } })
const device = { async handOver(from, to) { browser.waiting = browser.waiting.map((e) => (e === from ? to : e)) }, waitingFor: async () => [], forgetPerson: async () => {}, forgetAll: async () => {} }
meteor.mock('imports/api/client/offlineDevice', { deviceSlates: device, deviceUserId: () => Meteor.userId(), askIfGone() {}, endSession() {}, forgetDevice: async () => {}, forgetNames() {}, getOpenPage: () => null, ownNames: { keepOnlyFor() {} }, stopKeeping() {}, sweepCopies() {} })

/** A page opens in this browser (the one before is gone, with whatever it was waiting for). tab: the same tab's session storage. */
async function open({ tab = store(), ...more } = {}) {
  page = { hooks: [], running: new Set(), user: null, id: null, asked: [], tab, left: null, ...more }
  const mine = page
  Accounts.callLoginMethod = callLoginMethod
  globalThis.window = { localStorage: browser.local, sessionStorage: tab, addEventListener() {}, location: { pathname: '/', replace: live(mine, (to) => { mine.left = to }) } }
  globalThis.localStorage = browser.local; globalThis.sessionStorage = tab
  globalThis.document = { getElementById: () => null }
  pages += 1
  mine.social = await import(`../web/app/imports/api/client/social-signin.js?page=${pages}`)
  mine.hand = await import(`../web/app/imports/api/client/guest-handover.js?page=${pages}`)
  mine.out = await import(`../web/app/imports/api/client/signOut.js?page=${pages}`)
  mine.words = []
  mine.social.onSocialSignIn((result) => mine.words.push(result.text))
  const id = browser.local.getItem('Meteor.userId')
  if (id && mine.arrives !== false) { mine.id = id; mine.user = users[id]; for (const hook of mine.hooks) hook({ id, type: 'resume' }) }
  await settle()
  return mine
}
const start = (tab, guestToken, guest = true) => tab.setItem(SOCIAL_START_KEY, JSON.stringify({ service: 'google', guestToken, guest, next: '/', at: Date.now() }))
const signIn = (id, type = 'google', more = {}) => { Accounts.callLoginMethod({ result: { id, token: 'token-' + id, type }, ...more }); return settle() }
/** The guest's page has gone to Google and is back in the same tab. */
const backFromGoogle = async (more) => { session('g1', 'guest-1'); const tab = store(); start(tab, 'guest-1'); return open({ tab, ...more }) }

test('reloaded between the sign-in and the hand-over: the next page brings the slates', async () => {
  fresh()
  let was = await backFromGoogle({ leaveBefore: true })
  await signIn('m1')
  assert.equal(owner('s1'), 'g1')
  was = await open({ tab: was.tab })
  assert.equal(owner('s1'), 'm1')
  assert.deepEqual(was.words, ['The slate you made as a guest is now in your account.'])
  // done is done: nothing is asked again, and nothing of the guest stays in this browser
  calls = []
  await open()
  assert.deepEqual(calls, [])
  assert.ok(!Array.from({ length: browser.local.length }, (_, i) => browser.local.getItem(browser.local.key(i))).some((v) => v.includes('guest-1')))
})

test('reloaded while the account itself was still on its way, before any sign-in hook ran', async () => {
  fresh()
  await backFromGoogle()
  await signIn('m1', 'google', { stopAfterStore: true })
  await open() // (another tab: the tab's own storage is gone too)
  assert.equal(owner('s1'), 'm1')
})

test('a password or a passkey the same: reloaded or closed before it was through', async () => {
  for (const type of ['password', 'passkey']) {
    fresh(); session('g1', 'guest-1')
    const was = await open()
    was.hand.sessionToHandOver()
    await signIn('m1', type, { stopAfterStore: true })
    await open()
    assert.equal(owner('s1'), 'm1', type)
  }
})

test('the server fails, or there is no connection: tried again at every start until it is done', async () => {
  fresh(); broken = true
  await backFromGoogle()
  await signIn('m1')
  await open(); await open({ offline: true })
  assert.equal(owner('s1'), 'g1')
  broken = false
  await open()
  assert.equal(owner('s1'), 'm1')
})

test('the server was done and only its answer was lost: the changes waiting on this device still go along, and nothing moves twice', async () => {
  fresh(); browser.waiting = ['g1', 'other']
  await backFromGoogle({ answerLost: true })
  await signIn('m1')
  assert.deepEqual([owner('s1'), browser.waiting], ['m1', ['g1', 'other']])
  const next = await open()
  assert.deepEqual(browser.waiting, ['m1', 'other'])
  assert.deepEqual(next.words, [], 'nothing came over now, so nothing is said')
  calls = []; await open()
  assert.deepEqual(calls, [])
})

test('only ever to the account that took over from that guest: somebody else on this tablet gets nothing', async () => {
  fresh()
  await backFromGoogle({ leaveBefore: true })
  await signIn('m1')
  // their session ended here, a new guest came, and another person signed in
  browser.local.removeItem('Meteor.userId'); browser.local.removeItem('Meteor.loginToken')
  session('g2', 'guest-2')
  const tab = store(); start(tab, 'guest-2')
  await open({ tab })
  await signIn('m2')
  assert.deepEqual([owner('s1'), owner('s2')], ['g1', 'm2'])
  await open()
  assert.equal(owner('s1'), 'g1')
  // and it waits for its own person
  session('m1', 'token-m1')
  await open()
  assert.equal(owner('s1'), 'm1')
})

test('a start in this tab that is not the session signed out of brings nothing later on', async () => {
  fresh()
  const tab = store(); start(tab, 'guest-1')
  session('g2', 'guest-2')
  await open({ tab, leaveBefore: true })
  await signIn('m2')
  await open()
  assert.deepEqual([owner('s1'), owner('s2')], ['g1', 'g2'])
  // nor a sign-in that never said it brings a guest's slates (a school's launch over a guest's page)
  fresh(); session('g1', 'guest-1')
  const launch = store(); start(launch, 'guest-1')
  await open({ tab: launch })
  await signIn('m2', 'lti')
  await open()
  assert.equal(owner('s1'), 'g1')
})

// (reader-four, 2026-12-24)
test('a member\'s own session is written down for nobody, also one still being taken up when the sign-in page asked', async () => {
  for (const arrived of [false, true]) {
    fresh()
    const was = await open()
    session('m1', 'token-m1')
    was.hand.sessionToHandOver()
    if (arrived) { page.user = users.m1; page.id = 'm1'; was.hand.sessionToHandOver() }
    await signIn('m2', 'password', { stopAfterStore: true })
    assert.deepEqual(written(), [], arrived ? 'here by the time the button is pressed' : 'never seen on the page')
  }
})

test('someone else goes on at this computer (a class\'s sign-in card): nothing owed stays, and the next person gets nothing', async () => {
  fresh(); broken = true
  await backFromGoogle(); await signIn('m1')
  page.answer = true
  assert.equal(await page.out.signOutHere({ forget: true }), true)
  assert.equal(owedHere('m1').length, 0)
  broken = false
  browser.local.removeItem('Meteor.userId'); browser.local.removeItem('Meteor.loginToken')
  await signIn('m2', 'class'); await open()
  session('m1', 'token-m1'); await open()
  assert.equal(owner('s1'), 'g1')
})

test('started with the real button, and back before anybody knew who was here: still brought', async () => {
  for (const knew of [true, false]) {
    fresh(); session('g1', 'guest-1')
    const tab = store()
    const was = await open({ tab, arrives: knew ? undefined : false })
    was.social.startSocialSignIn({ service: 'google', loginStyle: 'popup' })
    await open({ tab, arrives: false })
    await signIn('m1', 'google', { stopAfterStore: true })
    assert.equal(written().length, knew ? 1 : 0, 'a session nobody could say whose it is, is not written down')
    await open()
    assert.equal(owner('s1'), knew ? 'm1' : 'g1')
  }
})

test('nobody can say whose it is: nothing moves, nothing is said, and the guest stays written down for 30 days', async () => {
  const DAY = 86400000
  const aged = (days) => { const [one] = written(); browser.local.setItem('slatebox:guest-owed:g1', JSON.stringify({ ...one, at: one.at - days * DAY })) }
  fresh(); session('g1', 'guest-1')
  await open()
  await signIn('m2', 'zoomPanel') // (says nothing of a guest)
  const only = written()
  assert.deepEqual(only.map(({ from, token, to }) => [from, token, to]), [['g1', 'guest-1', null]])
  const next = await open()
  assert.deepEqual([calls, next.words, next.hand.owedTokens(), owner('s1')], [[], [], [], 'g1'])
  // their session ends without a Sign out, and somebody else signs in: it stays
  browser.local.removeItem('Meteor.userId'); browser.local.removeItem('Meteor.loginToken')
  session('g2', 'guest-2')
  const tab = store(); start(tab, 'guest-2')
  await open({ tab }); await signIn('m1'); await open()
  assert.deepEqual([written(), owner('s1'), owner('s2')], [only, 'g1', 'm1'])
  aged(29); await open()
  assert.equal(written().length, 1)
  aged(2); await open()
  assert.deepEqual(written(), [])
})

test('what is written down for an account is never written over by one nobody can say the account of', async () => {
  const storage = store()
  owe(storage, { from: 'g1', token: 't', to: 'm1' }); owe(storage, { from: 'g1', token: 't2' })
  assert.deepEqual(owedTo(storage, 'm1').map(({ token }) => token), ['t'])
})

test('a sign-in that failed brings nobody along with a later one of another kind', async () => {
  fresh(); session('g1', 'guest-1')
  const was = await open()
  was.hand.sessionToHandOver()
  await signIn('m1', 'password', { error: new Error('no') })
  await signIn('m2', 'zoomPanel', { stopAfterStore: true })
  assert.deepEqual(written().map(({ to }) => to), [null])
})

test('a school\'s launch and a class\'s sign-in card leave nothing of a guest on the device', async () => {
  for (const type of ['lti', 'slateboxClass']) {
    fresh(); session('g1', 'guest-1')
    const was = await open()
    was.hand.sessionToHandOver()
    await signIn('m2', type)
    assert.deepEqual(written(), [], type)
  }
  // a card on a device that had a guest nobody can say the account of
  fresh(); session('g1', 'guest-1')
  await open(); await signIn('m2', 'zoomPanel')
  assert.equal(written().length, 1)
  assert.equal(await page.out.signOutHere({ forget: true }), true)
  assert.deepEqual(written(), [])
})

// My slates' own lines (DisplaySlates.jsx): asking for the list, and what is done with the answer
const listPage = readFileSync(new URL('../web/app/imports/ui/components/DisplaySlates.jsx', import.meta.url), 'utf8')
const from = listPage.indexOf('    let onPage = address.page'), asks = listPage.slice(from, listPage.indexOf('  }, [invokeRerender, ', from))
async function myList(onceHandedOver) {
  const shown = [], nothing = () => {}
  const list = async () => { const slatesNow = slates.filter((s) => s.userId === page.user._id).map((s) => s._id); await settle(); return { slates: slatesNow, counts: { total: slatesNow.length } } }
  const Asked = { userId: () => Meteor.userId(), call: (name, given, done) => { calls.push('list'); list().then((answer) => done(null, answer)) } }
  const ref = (current) => ({ current }), names = { Meteor: Asked, CONSTANTS, onceHandedOver, type: 'mine', slateFilter: { slateRecordsPerPage: 20 }, address: { only: [], not: [], words: '', page: 1 }, change: nothing, movedTo: ref(null), lastPageLeft: () => null,
    askedAt: ref(0), asking: ref(0), waiting: ref(false), searching: ref(false), askQuietly: ref(null), setLoading: nothing, setSlateFilter: nothing, setAnswer: nothing, setCourseCount: nothing, onSlatesLoaded: null, setSlates: (now) => shown.push(now),
    filtered: false, typed: ref(''), setHereWords: nothing, askedAgain: ref([]), waitingHere: async () => [], unsavedSince }
  new Function(...Object.keys(names), asks)(...Object.values(names)) // eslint-disable-line no-new-func
  await settle(); await settle(); await settle(); await settle()
  return shown
}

test('My slates opened next: a list asked for before the slates came over is asked for once more, and only then', async () => {
  assert.ok(from > 0)
  fresh()
  await backFromGoogle({ leaveBefore: true })
  await signIn('m1')
  let go
  const opening = open({ hold: new Promise((resolve) => { go = resolve }) })
  await settle(); await settle()
  const { onceHandedOver } = await import(`../web/app/imports/api/client/coming-over.mjs?page=${pages}`)
  calls = []
  const shown = myList(onceHandedOver)
  await settle(); go()
  assert.deepEqual(await shown, [[], ['s1']])
  await opening
  calls = []
  assert.deepEqual([await myList(onceHandedOver), calls], [[['s1']], ['list']])
})

test('Sign out with slates still on their way: brought first, else the person is asked, and nothing of the guest stays', async () => {
  fresh(); broken = true
  await backFromGoogle(); await signIn('m1')
  broken = false
  let now = page
  await now.out.signOut(); await settle()
  assert.deepEqual([owner('s1'), now.asked, now.left], ['m1', [], '/login'])

  fresh(); broken = true
  await backFromGoogle(); await signIn('m1')
  now = page; now.answer = false
  await now.out.signOut(); await settle()
  assert.deepEqual([now.asked, now.left], [['What you made as a guest is not in your account yet. Signing out now leaves it behind.'], null])
  assert.equal(now.hand.owedTokens().length, 1)
  now.answer = true
  await now.out.signOut(); await settle()
  assert.equal(now.left, '/login')
  broken = false; session('m1', 'token-m1')
  await open()
  assert.equal(owner('s1'), 'g1')
})

test('Sign out clears what nobody can say the account of, in every tab, and moves nothing; what another account is owed stays', async () => {
  fresh(); session('g1', 'guest-1')
  await open(); await signIn('m2', 'zoomPanel')
  const other = page // (a tab of theirs that stays open)
  owe(browser.local, { from: 'g2', token: 'guest-2', to: 'm1' })
  const here = await open()
  assert.equal(written().length, 2)
  await here.out.signOut(); await settle()
  assert.deepEqual([here.asked, here.left, calls, written().map(({ from }) => from)], [[], '/login', [], ['g2']])
  browser.local.removeItem('Meteor.userId'); browser.local.removeItem('Meteor.loginToken')
  page = other; page.user = users.m2; page.id = 'm2'
  await page.hand.bringOwed(); await settle()
  assert.deepEqual([written().map(({ from }) => from), owner('s1')], [['g2'], 'g1'])
})

test('Sign out never hangs on the last try: an answer that never comes is waited for 3 seconds, then the person decides', async () => {
  fresh(); broken = true
  await backFromGoogle(); await signIn('m1')
  broken = false
  const now = page
  now.hold = new Promise(() => {}); now.answer = true
  const began = Date.now()
  await now.out.signOut(); await settle()
  assert.ok(Date.now() - began < 9000, `${Date.now() - began} ms`)
  assert.deepEqual([now.asked.length, now.left, written()], [1, '/login', []])
  // with no connection it is not tried at all, and cleared all the same
  fresh(); broken = true
  await backFromGoogle(); await signIn('m1')
  page.offline = true; page.answer = true; calls = []
  await page.out.signOut(); await settle()
  assert.deepEqual([calls, page.asked.length, page.left, written()], [[], 1, '/login', []])
})

test('two tabs at once: the second waits for the first and does not ask again; one that sleeps holds nobody up', async () => {
  for (const asleep of [false, true]) {
    fresh(); broken = true
    await backFromGoogle(); await signIn('m1')
    broken = false; calls = []; locks.asleep = asleep
    const other = await import(`../web/app/imports/api/client/guest-handover.js?page=${pages + 1000}`)
    await Promise.all([page.hand.handOverGuest('guest-1'), other.handOverGuest('guest-1', { owed: true })])
    assert.deepEqual([calls.length, owner('s1')], [asleep ? 2 : 1, 'm1'])
  }
  locks.asleep = false
})
