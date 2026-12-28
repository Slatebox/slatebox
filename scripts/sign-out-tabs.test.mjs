// Sign out on a computer other people use: the conversations with Slatebox and the change that waits go from every tab of that person,
// also one that slept; a session that only ended keeps them for that person, and a guest who gets an account keeps their own.
// The real page code (client/signOut.js) in tabs that share one browser's localStorage, each with a session storage of its own.
// Run: node --import ./scripts/one-engine.mjs --test scripts/sign-out-tabs.test.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'

// every tab gets the app's modules afresh, as a browser's does
registerHooks({ resolve(specifier, context, next) {
  const found = next(specifier, context), tab = /[?&]tab=\d+/.exec(context.parentURL ?? '')?.[0]
  return tab && found.url.includes('/web/app/imports/api/') && !found.url.includes('tab=') ? { ...found, url: found.url + tab.replace('&', '?') } : found
} })

let browser, now, tabs = 0
const store = (heard) => {
  const kept = new Map(), put = (key, value) => { const from = now; if (value === null) kept.delete(key); else kept.set(key, value); heard?.(key, value, from) }
  return { get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => put(k, String(v)), removeItem: (k) => { if (kept.has(k)) put(k, null) }, names: () => [...kept.keys()] }
}
// a page reads who it is from its own tab; what runs there runs with that tab's window
const inTab = (tab, run) => { const was = now; now = tab; globalThis.window = tab.window; globalThis.localStorage = browser.local; globalThis.sessionStorage = tab.session; try { return run() } finally { now = was; if (was) { globalThis.window = was.window; globalThis.sessionStorage = was.session } } }
const Meteor = {
  user: () => now.user, userId: () => now.user?._id ?? null, status: () => ({ connected: true }), settings: {}, startup: (run) => run(), loggingIn: () => false,
  // Meteor's own order: the hooks run while the page still knows who it was, then the names of the session go from the browser
  logout: (done) => { const tab = now; for (const hook of tab.outs) hook(); tab.user = null; browser.local.removeItem('Meteor.userId'); browser.local.removeItem('Meteor.loginToken'); done?.() },
  callAsync: async () => null,
}
meteor.mock('meteor/meteor', { Meteor })
meteor.mock('meteor/accounts-base', { Accounts: { onLogin: (run) => now.ins.push(run), onLogout: (run) => now.outs.push(run), makeClientLoggedOut() {} } })
meteor.mock('meteor/tracker', { Tracker: { autorun: (run) => { now.runs.push(run); run() } } })
meteor.mock('imports/ui/router', { useLocation() {}, useNavigationType() {} })
meteor.mock('imports/ui/components/comment-drafts', { forgetDrafts() {} })
meteor.mock('imports/api/client/guest-handover', { bringOwed: async () => {}, owedTokens: () => [] })
meteor.mock('imports/api/client/offlineDevice', { deviceSlates: { waitingFor: async () => [], forgetPerson: async () => {} }, deviceUserId: () => Meteor.userId(), askIfGone() {}, endSession() {}, forgetDevice: async () => {}, forgetNames() {}, getOpenPage: () => null, ownNames: { keepOnlyFor() {} }, stopKeeping() {}, sweepCopies() {} })

const settle = () => new Promise((resolve) => { setTimeout(resolve, 15) })
const fresh = () => {
  browser = { tabs: [], asleep: new Set() }
  browser.local = store((key, newValue, from) => { for (const tab of browser.tabs) if (tab !== from && !browser.asleep.has(tab)) inTab(tab, () => tab.heard.filter(([type]) => type === 'storage').forEach(([, run]) => run({ key, newValue }))) })
  now = null
}
const session = (id) => { browser.local.setItem('Meteor.userId', id); browser.local.setItem('Meteor.loginToken', `t-${id}`) }
async function open(user, { keeps = store() } = {}) {
  const tab = { user, ins: [], outs: [], runs: [], heard: [], session: keeps, left: null }
  tab.window = { localStorage: browser.local, sessionStorage: keeps, addEventListener: (type, run) => tab.heard.push([type, run]), location: { pathname: '/canvas/x', replace: (to) => { tab.left = to } } }
  tabs += 1
  if (user) session(user._id)
  browser.tabs.push(tab); now = tab; globalThis.window = tab.window; globalThis.localStorage = browser.local; globalThis.sessionStorage = keeps
  globalThis.document = { getElementById: () => null, querySelector: () => null }
  tab.out = await import(`../web/app/imports/api/client/signOut.js?tab=${tabs}`)
  tab.words = await import(`../web/app/imports/api/common/clear-browser-storage.mjs?tab=${tabs}`)
  if (user) for (const run of tab.ins) run({ id: user._id, type: 'resume' })
  return tab
}
const ben = { _id: 'ben', isAnonymous: false }, ada = { _id: 'ada', isAnonymous: false }, guest = { _id: 'g1', isAnonymous: true }
const talks = (id, tab) => {
  for (const kind of ['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:']) browser.local.setItem(`${kind}${id}:s1`, '[{"message":"the letter to Mrs. Hill"}]')
  tab.session.setItem(`slatebox:waits:${id}:s1:canvas`, '{"id":"d","seal":"x"}')
}
const left = (id, ...of) => [browser.local, ...of.map(({ session: kept }) => kept)].flatMap((kept) => kept.names()).filter((key) => /native-chat|studio|waits/.test(key) && key.includes(`:${id}:`))

test('Sign out in one tab: the other tab keeps nothing of theirs either, at once', async () => {
  fresh()
  const other = await open(ben), here = await open(ben)
  talks('ben', here); talks('ben', other); talks('ada', other)
  other.session.setItem('sb-slate-trail', '[{"name":"Letters"}]')
  await here.out.signOut(); await settle()
  assert.equal(here.left, '/login')
  assert.deepEqual(left('ben', here, other), [])
  assert.equal(other.session.getItem('sb-slate-trail'), null)
  assert.equal(left('ada').length, 3, 'nobody else\'s conversations')
  // and it writes them no more while its page is still up
  assert.equal(inTab(other, () => other.words.mayKeepWords('ben')), false)
})

test('a tab that slept through it clears its own when it wakes, or is loaded again', async () => {
  fresh()
  const asleep = await open(ben), here = await open(ben)
  talks('ben', asleep); browser.asleep.add(asleep)
  await here.out.signOut(); await settle()
  assert.equal(left('ben', asleep).length, 1)
  // nobody told it, and still it writes nothing more of theirs: the mark in the browser says they left
  assert.equal(inTab(asleep, () => asleep.words.mayKeepWords('ben')), false)
  assert.equal(inTab(asleep, () => asleep.words.mayKeepWords('ada')), true)
  await open(null, { keeps: asleep.session })
  assert.deepEqual(left('ben', asleep), [])
  // (brought back from the browser's memory, with somebody else here by now)
  fresh()
  const kept = await open(ben), there = await open(ben)
  talks('ben', kept); browser.asleep.add(kept)
  await there.out.signOut(); await settle(); session('ada')
  inTab(kept, () => kept.heard.filter(([type]) => type === 'pageshow').forEach(([, run]) => run({ persisted: true })))
  assert.deepEqual(left('ben', kept), [])
})

test('a session that only ended keeps their words for them, in both tabs', async () => {
  fresh()
  const other = await open(ben), here = await open(ben)
  talks('ben', here); talks('ben', other)
  inTab(here, () => Meteor.logout()); await settle()
  assert.equal(left('ben', here, other).length, 5)
})

test('an account that is being deleted, and then is not: its words are still there', async () => {
  fresh()
  const other = await open(ben)
  talks('ben', other)
  const here = await open(ben), marks = await import(`../web/app/imports/api/common/left-here.mjs?tab=${tabs}`)
  inTab(here, () => marks.leavesHere('ben')); await settle()
  await open(ben)
  inTab(here, () => marks.cameBack('ben'))
  assert.equal(left('ben', other).length, 4)
  assert.equal(inTab(other, () => other.words.mayKeepWords('ben')), true)
})

test('what an earlier release kept under nobody\'s name goes as a page opens, and at Sign out', async () => {
  fresh()
  const ahead = () => { for (const id of ['null', 'undefined']) for (const kind of ['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:']) browser.local.setItem(`${kind}${id}:s1`, '[{"role":"user","content":"x"}]') }
  ahead(); browser.local.setItem('slatebox-map-studio:ada:s1', '[1]')
  const here = await open(ben)
  assert.deepEqual([left('null'), left('undefined'), left('ada').length], [[], [], 1])
  ahead(); await here.out.signOut(); await settle()
  assert.deepEqual([left('null'), left('undefined'), left('ada').length], [[], [], 1])
})

test('whose words a page may keep: nobody\'s never, a member\'s only as theirs, a guest\'s go along to the account they get', async () => {
  fresh()
  const tab = await open(guest), { mayKeepWords, ownerOf, wordsBelong } = tab.words
  for (const nobody of [null, undefined, '']) assert.equal(mayKeepWords(nobody), false)
  assert.equal(mayKeepWords('g1'), true)
  let whose = ownerOf('g1')
  assert.deepEqual([wordsBelong(whose, 'g1'), wordsBelong(whose, null)], ['g1', null])
  tab.user = ben; session('ben'); for (const run of tab.runs) run()
  assert.equal(wordsBelong(whose, 'ben'), 'ben')
  // now they are Ben's, and stay his
  tab.user = ada; session('ada'); for (const run of tab.runs) run()
  assert.equal(wordsBelong(whose, 'ada'), null)
  whose = ownerOf('ada')
  assert.equal(wordsBelong(whose, 'ada'), 'ada')
})

test('signed out, and back on the same page: their words are kept again', async () => {
  fresh()
  const tab = await open(ben)
  await tab.out.signOutHere({ forget: true }); await settle()
  assert.equal(tab.words.mayKeepWords('ben'), false)
  tab.user = ben; session('ben'); for (const run of tab.ins) run({ id: 'ben', type: 'password' })
  assert.equal(tab.words.mayKeepWords('ben'), true)
})
