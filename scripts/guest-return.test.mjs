// A guest signs in with Google from the slate they are on, and the page comes back to it (2026-12-24, seen on a phone): the
// slate was asked for a millisecond before the hand-over, the server said no, and its owner read "This slate is private".
// The page's own opening lines (Canvas.jsx), the sign-in's end (social-signin.js, guest-handover.js) and the server's rules
// (guest-handover.mjs, slate-open-role.mjs), over a small Meteor that answers one call after another, as a connection does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/guest-return.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { mock } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'
import { handOverGuest as bring } from '../web/app/imports/api/common/guest-handover.mjs'
import { SOCIAL_START_KEY } from '../web/app/imports/api/common/social-signin.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'

// ---- the server: what is stored, and one call after another
let users, slates, asked, line, held, device
const reset = () => {
  users = { g1: { _id: 'g1', isAnonymous: true, tokens: ['guest-token'] }, m1: { _id: 'm1', isAnonymous: false, tokens: [] } }
  slates = [{ _id: 's1', shareId: 'mine', userId: 'g1', options: { isPrivate: true } }, { _id: 's2', shareId: 'seen', userId: 'g1', options: { isPublic: true } }, { _id: 's4', shareId: 'board', userId: 'g1', options: { isPrivate: true }, creative: { kind: 'workshop' } },
    { _id: 's3', shareId: 'theirs', userId: 'other', options: { isPrivate: true }, words: 'a secret' }]
  asked = []
  line = Promise.resolve()
  held = null
  device = Promise.resolve()
}
const methods = {
  [CONSTANTS.methods.slates.open]: async (userId, { shareId }) => {
    const opened = await openSlateRole({ findSlate: async () => slates.find((s) => s.shareId === shareId) ?? null, findGrant: async () => null, listGrants: async () => [] }, shareId, users[userId])
    return opened?.slate ? { accessLevel: opened.accessLevel, slateBase: opened.slate } : null
  },
  [CONSTANTS.methods.users.handOverGuest]: async (memberId, guestToken) => {
    await held
    return bring({
      hashToken: (token) => token, findMember: async (id) => users[id], findGuest: async (token) => Object.values(users).find((u) => u.isAnonymous && u.tokens.includes(token)) ?? null,
      moves: [{ name: 'slates', move: async (from, to) => slates.filter((s) => s.userId === from).map((s) => { s.userId = to }).length }],
      endGuestSession: async (id) => { users[id].tokens = [] },
    }, { memberId, guestToken })
  },
}

// ---- the page's Meteor
let user = null
const hooks = []
const running = new Set()
const Meteor = {
  user: () => user, userId: () => user?._id ?? null, loginWithGoogle() {},
  callAsync: (name, given) => { const as = user._id; asked.push(name); const answer = line.then(() => methods[name](as, given)); line = answer.catch(() => {}); return answer },
}
meteor.mock('meteor/tracker', { Tracker: { nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} }, autorun: (fn) => { const c = { stop() { running.delete(run) } }; const run = () => fn(c); running.add(run); run(); return c } } })
meteor.mock('meteor/accounts-base', { Accounts: { loginServicesConfigured: () => false, _storedLoginToken: () => 'guest-token', onLogin: (fn) => hooks.push(fn), onLoginFailure() {} } })
meteor.mock('meteor/service-configuration', { ServiceConfiguration: { configurations: { findOne: () => null } } })
meteor.mock('meteor/meteor', { Meteor })
meteor.mock('imports/api/client/microsoft-signin', {})
meteor.mock('imports/api/client/offlineDevice', { deviceSlates: { handOver: () => device }, deviceUserId: () => user?._id ?? null })
const store = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) } }
globalThis.window = { sessionStorage: store() }
globalThis.localStorage = store()
globalThis.document = { getElementById: () => null }
await import('../web/app/imports/api/client/social-signin.js')
const { COMING_OVER_MS, onceHandedOver } = await import('../web/app/imports/api/client/coming-over.mjs')

const arrives = (next) => { user = next; for (const run of [...running]) run() }
const startedHere = () => window.sessionStorage.setItem(SOCIAL_START_KEY, JSON.stringify({ service: 'google', guestToken: 'guest-token', next: '/canvas/mine', at: Date.now() }))
const signedIn = () => { for (const fn of hooks) fn({ type: 'google' }) }
const settle = () => new Promise((resolve) => { setTimeout(resolve, 5) })

// ---- the page's own lines: from asking for the slate to what it goes on with
const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
const part = (from, to) => { const at = canvas.indexOf(from); assert.ok(at > 0, from); return canvas.slice(at, canvas.indexOf(to, at)) }
// (fromHere: how this page asks, a course's learner or a project link with it; here the input as it is)
const withOpenNow = `const withProjectKey = (input) => input\nconst fromHere = (input) => input\nconst pageName = { current: null }\nconst asEmbed = true, wordsWent = () => {}\n${part('  const openNow = async (standsOn) =>', '\n  }\n')}\n  }\n`
const AsyncFunction = (async () => {}).constructor
const opens = (id) => new AsyncFunction('Meteor', 'CONSTANTS', 'onceHandedOver', 'id', 'startWait', `${withOpenNow}
  const active = true, opening = {}, askedAt = { current: 0 }, setOpenStalled = () => {}
  ${part('      askedAt.current = Date.now()', '      settleName(id, getSlate)')}
  return getSlate`)(Meteor, CONSTANTS, onceHandedOver, id, (step, run) => run())
const [OPEN, HAND] = [CONSTANTS.methods.slates.open, CONSTANTS.methods.users.handOverGuest]

test('back from Google, the slate asked for just before the hand-over: it opens as the account\'s own', async () => {
  reset(); startedHere()
  user = { _id: 'm1', isAnonymous: false }
  const page = opens('mine')
  signedIn()
  assert.equal((await page)?.accessLevel, 'EDIT')
  assert.deepEqual(asked, [OPEN, HAND, OPEN])
})

test('the same with the hand-over first, or slow, or the account\'s guest flag late', async () => {
  reset(); startedHere()
  user = { _id: 'm1', isAnonymous: false }
  signedIn()
  assert.equal((await opens('mine'))?.accessLevel, 'EDIT')

  reset(); startedHere()
  let goOn; held = new Promise((resolve) => { goOn = resolve })
  let page = opens('mine'), told = false
  page.then(() => { told = true })
  signedIn()
  await settle()
  assert.equal(told, false, 'no box while the slates are on their way')
  goOn()
  assert.equal((await page)?.accessLevel, 'EDIT')

  reset(); startedHere()
  user = { _id: 'm1' }
  told = false; page = opens('mine'); page.then(() => { told = true })
  signedIn()
  await settle()
  assert.deepEqual([asked, told], [[OPEN], false], 'the server said no, and the hand-over has not even begun')
  arrives({ _id: 'm1', isAnonymous: false })
  assert.equal((await page)?.accessLevel, 'EDIT')
})

test('their own public slate opens to edit, not as a visitor sees it', async () => {
  reset(); startedHere()
  user = { _id: 'm1', isAnonymous: false }
  const page = opens('seen')
  signedIn()
  assert.equal((await page)?.accessLevel, 'EDIT')
})

test('somebody else\'s slate stays closed after a hand-over, with nothing of it', async () => {
  reset(); startedHere()
  user = { _id: 'm1', isAnonymous: false }
  const page = opens('theirs')
  signedIn()
  assert.equal(await page, null)
})

test('with no hand-over the answer stands at once, asked for once: any slate, a sign-in with no guest before it, one signed out of', async () => {
  reset(); await settle()
  user = { _id: 'm1', isAnonymous: false }
  assert.equal(await opens('theirs'), null)
  assert.deepEqual(asked, [OPEN])
  signedIn() // (no start in this tab)
  assert.equal(await opens('theirs'), null)
  assert.deepEqual(asked, [OPEN, OPEN])
  // a hand-over that will not come holds nobody up
  startedHere(); user = { _id: 'm1' }
  signedIn()
  arrives(null)
  user = { _id: 'm1', isAnonymous: false }; running.clear()
  await settle()
  assert.equal(await opens('theirs'), null)
  assert.deepEqual(asked, [OPEN, OPEN, OPEN])
})

test('a hand-over that never ends holds the page 10 seconds at most: a storage that does not answer, a guest flag that does not come', async () => {
  let answers = () => {}
  const soon = async () => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) } // eslint-disable-line no-await-in-loop
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    for (const [who, stuck, answer] of [[{ _id: 'm1', isAnonymous: false }, true, 'EDIT'], [{ _id: 'm1' }, false, undefined]]) {
      reset(); startedHere()
      if (stuck) device = new Promise((resolve) => { answers = resolve })
      user = who
      let told = false
      const page = opens('mine'); page.then(() => { told = true })
      signedIn()
      await soon()
      mock.timers.tick(COMING_OVER_MS - 1)
      await soon()
      assert.equal(told, false)
      mock.timers.tick(1)
      await soon()
      assert.equal(told, true)
      assert.equal((await page)?.accessLevel, answer)
      // and nobody waits for it again
      await new Promise((resolve) => { setImmediate(resolve) })
      told = false
      opens('theirs').then(() => { told = true })
      await soon()
      assert.equal(told, true)
      running.clear()
      answers()
      await soon()
    }
  } finally { mock.timers.reset() }
  assert.equal(COMING_OVER_MS, 10000)
})

test('an open page that is told it may not have the slate asks after the hand-over too', async () => {
  const look = new AsyncFunction('Meteor', 'CONSTANTS', 'onceHandedOver', 'id', `${withOpenNow}
    return ({ ${part('    look: ', '    mayWrite')} }).look()`)
  reset(); startedHere()
  user = { _id: 'm1', isAnonymous: false }
  const page = look(Meteor, CONSTANTS, onceHandedOver, 'mine')
  signedIn()
  assert.equal((await page)?.accessLevel, 'EDIT')
  // and a board that says it may not be had: the page leaves only when the slate is not theirs after it either
  const lost = async (id) => {
    let left = false, dropped = 0
    await new AsyncFunction('Meteor', 'CONSTANTS', 'onceHandedOver', 'id', 'wordsKept', 'leaveWithoutAccess', 'dropBoard', `${withOpenNow}
      const active = true
      ${part("      let found\n      const since", '    }, 600)')}`)(Meteor, CONSTANTS, onceHandedOver, id, async () => {}, () => { left = true }, () => { dropped += 1 })
    return { left, dropped }
  }
  // (theirs still, and its board is gone: the page goes on without the board; one that still has its board keeps it)
  for (const [id, ends] of [['mine', { left: false, dropped: 1 }], ['board', { left: false, dropped: 0 }], ['theirs', { left: true, dropped: 0 }]]) {
    reset(); startedHere()
    user = { _id: 'm1', isAnonymous: false }
    const gone = lost(id)
    signedIn()
    assert.deepEqual(await gone, ends, id)
  }
})
