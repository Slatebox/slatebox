// A guest who signs in to an account brings the slates they made as the guest (owner 2026-12-02). The
// page keeps the guest's session token from before the sign-in and hands it over after it; the server
// moves the guest's slates only for a guest's token, only to a member, and only once.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { handOverGuest, handedOverText } from '../web/app/imports/api/common/guest-handover.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

function world() {
  const users = { g1: { _id: 'g1', isAnonymous: true, tokens: ['h:guest-token'] }, m1: { _id: 'm1', isAnonymous: false, tokens: ['h:member-token'] }, g2: { _id: 'g2', isAnonymous: true, tokens: [] } }
  const slates = [{ _id: 's1', userId: 'g1' }, { _id: 's2', userId: 'g1' }, { _id: 's3', userId: 'm1' }, { _id: 's4', userId: 'other' }]
  const snapshots = [{ userId: 'g1' }, { userId: 'other' }]
  const logged = []
  const move = (rows, field = 'userId') => async (from, to) => { let n = 0; for (const row of rows) if (row[field] === from) { row[field] = to; n += 1 } return n }
  const deps = {
    hashToken: (token) => 'h:' + token,
    findGuest: async (hashed) => Object.values(users).find(u => u.isAnonymous === true && u.tokens.includes(hashed)) || null,
    findMember: async (id) => users[id] || null,
    moves: [{ name: 'slates', move: move(slates) }, { name: 'snapshots', move: move(snapshots) }],
    endGuestSession: async (guestId, memberId) => { users[guestId].tokens = []; users[guestId].handedOverTo = memberId },
    log: (entry) => logged.push(entry),
  }
  return { users, slates, snapshots, logged, deps }
}

test('a guest\'s slates move to the member who signed in, and only theirs', async () => {
  const w = world()
  const result = await handOverGuest(w.deps, { memberId: 'm1', guestToken: 'guest-token' })
  // `from`: the guest the token proves, whose changes waiting in this browser go along (offline-slates.mjs handOver)
  assert.deepEqual(result, { moved: 2, counts: { slates: 2, snapshots: 1 }, from: 'g1' })
  assert.deepEqual(w.slates.map(s => s.userId), ['m1', 'm1', 'm1', 'other'])
  assert.deepEqual(w.snapshots.map(s => s.userId), ['m1', 'other'])
  // The guest's session ends, so it is handed over once and never resumed.
  assert.deepEqual(w.users.g1.tokens, [])
  assert.equal(w.users.g1.handedOverTo, 'm1')
  assert.deepEqual(w.logged, [{ guestId: 'g1', memberId: 'm1', counts: { slates: 2, snapshots: 1 } }])
  assert.deepEqual(await handOverGuest(w.deps, { memberId: 'm1', guestToken: 'guest-token' }), { moved: 0, reason: 'no-guest' })
})

test('nothing moves for a member\'s token, a stale token, a guest caller, or no caller', async () => {
  const w = world()
  assert.equal((await handOverGuest(w.deps, { memberId: 'm1', guestToken: 'member-token' })).reason, 'no-guest', 'a member is never a guest to hand over')
  assert.equal((await handOverGuest(w.deps, { memberId: 'm1', guestToken: 'gone' })).reason, 'no-guest')
  assert.equal((await handOverGuest(w.deps, { memberId: 'g2', guestToken: 'guest-token' })).reason, 'not-member', 'only a member receives')
  assert.equal((await handOverGuest(w.deps, { memberId: null, guestToken: 'guest-token' })).reason, 'not-member')
  assert.equal((await handOverGuest(w.deps, { memberId: 'm1', guestToken: '' })).reason, 'no-guest')
  assert.equal((await handOverGuest(w.deps, { memberId: 'm1', guestToken: 'x'.repeat(201) })).reason, 'no-guest')
  assert.deepEqual(w.slates.map(s => s.userId), ['g1', 'g1', 'm1', 'other'])
  assert.deepEqual(w.users.g1.tokens, ['h:guest-token'])
})

test('asked again after it was done: only the member it went to hears so, and nothing moves', async () => {
  const w = world()
  w.deps.findHandedOver = async (id, to) => (w.users[id]?.isAnonymous && w.users[id].handedOverTo === to ? { _id: id } : null)
  w.users.m2 = { _id: 'm2', isAnonymous: false, tokens: [] }
  const ask = (memberId, guestId, guestToken = 'guest-token') => handOverGuest(w.deps, { memberId, guestToken, guestId })
  assert.equal((await ask('m1', 'g1')).moved, 2)
  assert.deepEqual(await ask('m1', 'g1'), { moved: 0, reason: 'done', from: 'g1' })
  assert.deepEqual(await ask('m2', 'g1'), { moved: 0, reason: 'no-guest' })
  assert.deepEqual(await ask('m1', 'g2'), { moved: 0, reason: 'no-guest' }, 'a guest that went nowhere is not told of, and stays')
  assert.deepEqual(w.slates.map(s => s.userId), ['m1', 'm1', 'm1', 'other'])
})

test('the page says what came over, and nothing when nothing did', () => {
  assert.equal(handedOverText(0), null)
  assert.equal(handedOverText(undefined), null)
  assert.equal(handedOverText(1), 'The slate you made as a guest is now in your account.')
  assert.equal(handedOverText(3), 'The 3 slates you made as a guest are now in your account.')
})

test('every sign-in page hands the guest over, and the server method is wired and limited', () => {
  const login = app('imports/ui/pages/Login.jsx')
  assert.match(login, /const \[guestSession\] = React\.useState\(\(\) => sessionToHandOver\(\)\)/)
  assert.match(login, /const token = sessionToHandOver\(\) \|\| guestSession\n    Meteor\.loginWithPassword/)
  assert.match(login, /const text = await handOverGuest\(token\)/)
  assert.match(login, /const passkeySignedIn = \(\) => signedIn\(guestSession\)/)
  // an emailed link's page: the guest's session is read before every sign-in it makes, and handed over after it
  const link = app('imports/ui/pages/ConfirmAddress.jsx')
  assert.match(link, /const guest = sessionToHandOver\(\)\n    const session = await Meteor\.callAsync\(CONSTANTS\.methods\.users\.attemptLoginWithLink/)
  assert.match(link, /await signIn\(session\)\n    const text = await handOverGuest\(guest\)/)
  assert.match(link, /await signIn\(result\.token\)\n      const text = await handOverGuest\(guest\)/)
  assert.match(link, /const guest = sessionToHandOver\(\)\n    \/\/ every session of the account ends/)
  const client = app('imports/api/client/guest-handover.js')
  assert.match(client, /if \(isMember\(Meteor\.user\(\)\)\) return null/)
  const server = app('server/methods/guest-handover.js')
  assert.match(server, /check\(guestToken, String\)/)
  // (who asks, the session and the guest given: account-private-rows.test.mjs runs the method itself)
  assert.match(server, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.users\.handOverGuest/)
  for (const collection of ['Slates', 'SlateSnapshots', 'SlatePresentations', 'SlatePresentationConversations', "SlateAccess, 'owningUserId'", "SlateTrash, 'userId', \\['slate.userId'\\]"])
    assert.match(server, new RegExp('reassign\\(' + collection))
  assert.match(app('server/main.js'), /import '\.\/methods\/guest-handover'/)
  // The account menu no longer says a guest's slates are lost by signing in.
  assert.doesNotMatch(app('imports/ui/components/AccountMenu.jsx'), /you cannot open them/)
})

test('a guest is never made over a sign-in under way, nor when one ends signed in', () => {
  const make = app('imports/api/client/createAnonymousUser.js')
  assert.match(make, /if \(Meteor\.loggingIn\(\)\) return/)
  assert.match(make, /if \(await signInSettled\(\)\) return undefined/)
})
