// Only the browser a guest was admitted in can act as them (web/app/server/common/guest-id.mjs), run as Meteor runs it:
// the admission, the live room's token, a save, the Join and the keep, on the real methods. What others can see of a
// guest, their number in the room, their key there or the id in a slate's history, is of no use for any of it.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { guestFor, guestIdFrom, isGuestSecret, keptGuest } from '../web/app/imports/api/common/guest-secret.mjs'
import { personKeyFor } from '../web/app/server/common/person-key.mjs'
import { guestIdOf } from '../web/app/server/common/guest-id.mjs'

const KEYS = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
meteor.Meteor.settings.slateboxAPI = { ...KEYS }
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'ws://relay.invalid' }
globalThis.fetch = async () => { throw new Error('guest-id: no network in this test') }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
for (const file of ['collaborators', 'organizations', 'slates', 'creative-slates']) await import(`../web/app/server/methods/${file}.js`)
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
relaySeats.stop()
const { db } = meteor
// making the guest account itself is Meteor's (accounts-password): a row, and a session token for it
let accounts = 0
Object.assign(meteor.Accounts, {
  createUserAsync: async (user) => { const _id = `made${++accounts}`; await db.users.insertOne({ _id, emails: [{ address: user.email }], profile: user.profile ?? {} }); return _id },
  _generateStampedLoginToken: () => ({ token: `token-${accounts}`, when: new Date() }),
  _hashStampedToken: (stamped) => ({ hashedToken: `hash-${stamped.token}`, when: stamped.when }),
  _insertLoginToken: async () => {},
  _insertHashedLoginToken: async () => {},
})

const digest = (text) => createHash('sha256').update(text).digest('hex')
// what a browser sends: the id, and the secret it is made from
const guestOf = (letter) => { const guestSecret = `gs_${letter.repeat(43)}`; return { guestCollaboratorId: guestIdFrom(guestSecret, digest), guestSecret } }
const GUEST = guestOf('A')
const STRANGER = guestOf('B')
const ID = GUEST.guestCollaboratorId
// a browser of the version before: an id of its own, no secret
const EARLIER = { guestCollaboratorId: '1234567890' }
// everything a stranger could send to pass for the guest: the id, alone or with a secret that is not its own, or as a secret
const CLAIMS = [{ guestCollaboratorId: ID }, { guestCollaboratorId: ID, guestSecret: STRANGER.guestSecret }, { guestCollaboratorId: ID, guestSecret: ID }]
const PROOF = 'c'.repeat(48)
let connections = 0
const browser = () => ({ userId: null, connection: { id: `c${++connections}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const admit = (at, sent, slateId = 'plain') => meteor.call('organizations.trackGuest', at, { slateId, ...sent })
const NOTES = [{ options: { id: 'a', text: 'First' } }]
const save = (at, sent, text = 'Changed', more = {}) => meteor.call('slates.update', at, {
  slate: { options: { id: 'plain' }, shareId: 'plain1', nodes: [{ options: { id: 'a', text } }] }, ...sent, routeKey: 'plainkey', ...more })
const room = ({ guestCollaboratorId, guestSecret }) => ({ id: guestCollaboratorId, ...(guestSecret && { guestSecret }), shareId: 'plain1', routeKey: 'plainkey' })
const init = (at, sent) => meteor.call('collaborators.init', at, room(sent))
const why = (promise) => promise.then(() => null, (error) => error.error)

// The admission is one pipeline update (guest-admission.mjs), which the in-memory database does not run: its few operators here.
// (nor $expr with $ifNull, the receipt's age: every receipt in this file is of now)
const value = (what, row) => {
  if (typeof what === 'string' && what.startsWith('$')) return row[what.slice(1)]
  if (Array.isArray(what)) return what.map((one) => value(one, row))
  if (!what || typeof what !== 'object') return what
  const [[name, of]] = Object.entries(what)
  if (name === '$literal') return of
  const [a, b, c] = value(of, row)
  return { $ifNull: () => a ?? b, $gt: () => a > b, $cond: () => (a ? b : c) }[name]()
}
const pipelines = (views) => {
  if (views.pipelines) return
  const { updateOne } = views
  const fresh = (where) => { if (!where?.$expr) return where; const { $expr: _, ...rest } = where; return rest }
  for (const name of ['find', 'findOne', 'updateMany']) { const real = views[name]; Object.assign(views, { [name]: (where, ...rest) => real.call(views, fresh(where), ...rest) }) }
  Object.assign(views, { pipelines: true, updateOne: async (asked, update, options) => {
    const where = fresh(asked)
    if (!Array.isArray(update)) return updateOne.call(views, where, update, options)
    const row = await views.findOne(where) ?? {}
    return updateOne.call(views, where, { $set: Object.fromEntries(Object.entries(update[0].$set).map(([key, what]) => [key, value(what, row)])) }, options)
  } })
}

beforeEach(async () => {
  meteor.resetDb()
  pipelines(db.guestViews)
  await db.users.insertOne({ _id: 'owner', emails: [{ address: 'owner@example.com', verified: true }], profile: { firstName: 'Olive' } })
  await db.slates.insertMany([
    { _id: 'plain', shareId: 'plain1', userId: 'owner', nodes: NOTES, options: { id: 'plain', name: 'Plain', isUnlisted: true } },
    { _id: 'board', shareId: 'board1', userId: 'owner', nodes: [], options: { id: 'board', name: 'Board', isUnlisted: true },
      creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop: { version: 1, title: 'Kickoff', lanes: [{ id: 'todo', label: 'To do' }], cards: [] } } } },
  ])
  await db.slateAccess.insertMany([
    { _id: 'l1', slateId: 'plain', type: 'unlisted', userId: null, owningUserId: 'owner', accessKey: 'plainkey', slateAccessPermissionId: 'EDIT' },
    { _id: 'l2', slateId: 'board', type: 'unlisted', userId: null, owningUserId: 'owner', accessKey: 'boardkey', slateAccessPermissionId: 'EDIT' },
  ])
})

test('a guest\'s id counts only with the secret it is made from', () => {
  assert.match(ID, /^g_[0-9a-f]{32}$/)
  assert.equal(guestIdOf(ID, GUEST.guestSecret), ID)
  for (const claim of CLAIMS) assert.equal(guestIdOf(claim.guestCollaboratorId, claim.guestSecret), null)
  // and a secret sent as an id, or no id at all, is nobody
  for (const sent of [GUEST.guestSecret, 'gs_short', 'g_', '', null, undefined, 7, { $ne: null }, 'x'.repeat(129)]) assert.equal(guestIdOf(sent, GUEST.guestSecret), null)
  // a browser's id from an earlier release is itself, until its day is over
  assert.equal(guestIdOf('1234567890'), '1234567890')
})

test('the browser keeps one secret for a day, in a cookie of its own; an id from an earlier release first runs out', () => {
  const jar = new Map()
  const kept = []
  const names = { secret: 'secret', earlier: 'earlier' }
  const own = { cookies: { get: (name) => jar.get(name), set: (name, value, options) => { jar.set(name, value); kept.push([name, options]) } }, names, digest }
  let made = 0
  const here = (more = {}) => guestFor({ ...own, random: () => String((made += 1)).padStart(43, '0'), ...more })
  assert.equal(keptGuest(own), null)
  const first = here({ secure: true })
  assert.ok(isGuestSecret(first.guestSecret))
  assert.equal(guestIdOf(first.guestCollaboratorId, first.guestSecret), first.guestCollaboratorId, 'the server makes the same id')
  assert.deepEqual(here(), first, 'a reload and a second tab are the same guest')
  assert.deepEqual(kept, [['secret', { expires: 1, sameSite: 'Lax', secure: true }]], 'the earlier cookie, whose value goes to the live room, never holds it')
  jar.clear()
  jar.set('earlier', '1234567890')
  assert.deepEqual(here(), EARLIER)
  // a browser that keeps nothing has one for the page
  assert.ok(isGuestSecret(here({ cookies: { get: () => undefined, set() {} } }).guestSecret))
})

test('the server stores the guest\'s id, and their secret nowhere', async () => {
  const at = browser()
  assert.equal((await admit(at, GUEST)).allow, true)
  const details = await init(at, GUEST)
  assert.equal(details.relayRole, 'write')
  // the person the others count once: the same key at init and while they stay (refresh), by the guest's id
  assert.equal(details.personKey, personKeyFor({ visitorId: ID, slate: 'plain1' }, KEYS.secretKey))
  await save(at, GUEST)
  await relaySeats.look()
  assert.equal((await db.guestViews.findOne({ slateId: 'plain' })).guestCollaboratorId, ID)
  assert.equal((await db.slateEvents.findOne({ slateId: 'plain' })).actor.visitor, ID, 'and the history names them by it')
  const all = JSON.stringify(await Promise.all(['guestViews', 'slates', 'slateEvents', 'relaySeats', 'auditEvents', 'collaboration', 'users'].map((name) => db[name].find({}).toArray())))
  assert.ok(all.includes(ID))
  // Pieces of the secret itself, with and without its prefix: "gs_" alone also turns up in a random id now and then.
  for (const piece of [GUEST.guestSecret.slice(0, 11), GUEST.guestSecret.slice(3, 15)]) {
    assert.equal(all.includes(piece), false, 'nothing stored holds the secret')
    assert.equal(JSON.stringify(details).includes(piece), false, 'nothing sent back holds the secret')
  }
})

test('whatever a stranger sees of a guest does not make them that guest: not admitted, not saved, another person in the room', async () => {
  const at = browser()
  await admit(at, GUEST)
  const known = await init(at, GUEST)
  const thief = browser()
  for (const claim of CLAIMS) {
    assert.equal((await admit(thief, claim)).allow, false)
    assert.equal(await why(save(thief, claim)), 'save-denied')
    assert.notEqual((await init(thief, claim)).relayRole, 'write')
    assert.notEqual((await meteor.call('collaborators.refresh', thief, room(claim))).relayRole, 'write')
  }
  for (const seen of [...CLAIMS, ...[known.personKey, '4021337'].map((guestCollaboratorId) => ({ guestCollaboratorId }))]) assert.notEqual((await init(browser(), seen)).personKey, known.personKey)
  // and a save of the stranger's own is written as the stranger's
  await admit(thief, STRANGER)
  await save(thief, STRANGER, 'By the stranger')
  assert.deepEqual((await db.slateEvents.find({ slateId: 'plain' }).toArray()).map((row) => row.actor.visitor), [STRANGER.guestCollaboratorId])
})

test('the guest\'s Join is theirs: a stranger cannot use it up', async () => {
  const at = browser()
  await admit(at, GUEST, 'board')
  const thief = browser()
  for (const claim of CLAIMS) {
    await admit(thief, claim, 'board')
    assert.equal(await why(meteor.call('creativeSlates.createGuest', thief, 'boardkey')), 'unavailable')
  }
  const joined = await meteor.call('creativeSlates.createGuest', at, 'boardkey')
  assert.equal(typeof joined.token, 'string')
})

test('a second Join takes back the guest it made', async () => {
  const joins = async (meanwhile) => {
    const at = browser()
    await admit(at, GUEST, 'board')
    const { updateOne } = db.guestViews
    let made
    db.guestViews.updateOne = async (selector, change, ...more) => {
      if (!change?.$set?.joinedUserId) return updateOne.call(db.guestViews, selector, change, ...more)
      made = change.$set.joinedUserId
      await db.users.updateOne({ _id: made }, { $set: meanwhile })
      return { matchedCount: 0, modifiedCount: 0 }
    }
    try { assert.equal(await why(meteor.call('creativeSlates.createGuest', at, 'boardkey')), 'unavailable') } finally { db.guestViews.updateOne = updateOne }
    assert.ok(made)
    return db.users.findOne({ _id: made })
  }
  assert.equal(await joins({ isAnonymous: true }), null)
  assert.ok(await joins({ isAnonymous: false }))
})

test('the offer to keep their edits stays the guest\'s, whatever strangers save', async () => {
  const at = browser()
  await admit(at, GUEST)
  assert.equal((await save(at, GUEST, 'Mine', { keepProof: PROOF, hasLocalEdit: true })).canKeep, true)
  for (const sent of [...CLAIMS, STRANGER]) {
    const thief = browser()
    await admit(thief, sent)
    await save(thief, sent, 'Theirs', { keepProof: 'd'.repeat(48), hasLocalEdit: true }).catch(() => {})
  }
  assert.equal(await meteor.call('slates.canKeepNativeEdit', at, 'plainkey', PROOF), true)
})

test('during a release: what a server of the version before wrote for a guest is theirs here, their offer to keep included', async () => {
  // it takes the id alone, as any visitor's, and knows nothing of the secret
  const at = Date.now()
  await db.guestViews.insertOne({ _id: JSON.stringify(['guest', 'plain', ID, null]), guestCollaboratorId: ID, slateId: 'plain', userId: null, actualGuest: true,
    timestamp: at, passId: 'pass', passStartedAt: at, nativeEditProof: digest(PROOF), nativeEditKey: 'plainkey', joinedUserId: null })
  const guest = browser()
  assert.equal((await init(guest, GUEST)).relayRole, 'write')
  await save(guest, GUEST, 'Still here')
  await admit(guest, GUEST)
  assert.equal(await meteor.call('slates.canKeepNativeEdit', guest, 'plainkey', PROOF), true)
  assert.deepEqual((await db.guestViews.find({}).toArray()).map((row) => row.passId), ['pass'], 'one admission, whichever server')
})

test('a guest already on a slate, whose browser has an id from before, goes on as they were', async () => {
  const at = browser()
  assert.equal((await admit(at, EARLIER)).allow, true)
  assert.equal((await init(at, EARLIER)).relayRole, 'write')
  assert.equal((await save(at, EARLIER, 'Mine', { keepProof: PROOF, hasLocalEdit: true })).canKeep, true)
  assert.equal((await db.guestViews.findOne({ slateId: 'plain' })).guestCollaboratorId, '1234567890')
})

test('a guest\'s save refused for want of an admission: the page asks to be let in again and saves; one no longer let in is told', async () => {
  meteor.mock('imports/api/client/connectionWatch', { trackSave: (saving) => saving })
  const { default: saveSlateLite } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const page = (text) => ({ shareId: 'plain1', exportJSON: () => JSON.stringify({ options: { id: 'plain' }, shareId: 'plain1', nodes: [{ options: { id: 'a', text } }] }) })
  const words = async () => (await db.slates.findOne({ _id: 'plain' })).nodes[0].options.text
  assert.equal(await saveSlateLite({ slate: page('After a day'), routeKey: 'plainkey', ...GUEST }), true)
  assert.equal(await words(), 'After a day')
  await db.guestViews.deleteMany({})
  await db.slates.updateOne({ _id: 'plain' }, { $set: { options: { id: 'plain', name: 'Plain', isPrivate: true } } })
  assert.equal(await why(saveSlateLite({ slate: page('Too late'), routeKey: 'plainkey', ...GUEST })), 'save-denied')
  assert.equal(await words(), 'After a day')
})

test('a guest whose admission has gone (a day over) gets it back with the next room token; a changed access stays changed', async () => {
  const { letInAgain, roomTokens } = await import('../web/app/imports/api/client/letInAgain.js')
  const at = browser()
  await admit(at, GUEST)
  const details = await init(at, GUEST)
  const roles = []
  const carried = []
  const next = roomTokens({
    role: details.relayRole,
    pass: details.wsParams.token,
    refresh: async (pass) => { const fresh = await meteor.call('collaborators.refresh', at, { ...room(GUEST), pass }); roles.push(fresh.relayRole); return fresh },
    carry: async (fresh, pass) => { carried.push([pass, fresh.wsParams?.token ?? null]) },
    again: () => letInAgain({ slateId: 'plain', ...GUEST }),
  })
  await next()
  assert.deepEqual(roles.splice(0), ['write'])
  await db.guestViews.deleteMany({})
  assert.ok((await next()).token)
  assert.deepEqual(roles.splice(0), ['read', 'write'])
  // each token carries on from the one before: the open connection is moved, never dropped
  carried.reduce((before, [from, to]) => { assert.equal(from, before); return to }, details.wsParams.token)
  // the link now lets people view only: asked once more, then left at that
  await db.slateAccess.updateOne({ _id: 'l1' }, { $set: { slateAccessPermissionId: 'READ' } })
  await next(); await next()
  assert.deepEqual(roles, ['read', 'read', 'read'])
})
