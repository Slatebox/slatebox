// Only the browser a guest was admitted in can act as them (web/app/server/common/guest-id.mjs), run as Meteor runs it:
// the admission, the live room's token, a save, the Join and the keep, on the real methods. What others can see of a
// guest, their number in the room, their key there or the id in a slate's history, is of no use for any of it.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { guestSecretFor, isGuestSecret } from '../web/app/imports/api/common/guest-secret.mjs'
import { personKeyFor } from '../web/app/server/common/person-key.mjs'
import { carryAdmission, guestIdOf } from '../web/app/server/common/guest-id.mjs'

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

const GUEST = `gs_${'A'.repeat(43)}`
const STRANGER = `gs_${'B'.repeat(43)}`
const PROOF = 'c'.repeat(48)
let connections = 0
const browser = () => ({ userId: null, connection: { id: `c${++connections}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const admit = (at, sent, slateId = 'plain') => meteor.call('organizations.trackGuest', at, { slateId, guestCollaboratorId: sent })
const NOTES = [{ options: { id: 'a', text: 'First' } }]
const save = (at, sent, text = 'Changed', more = {}) => meteor.call('slates.update', at, {
  slate: { options: { id: 'plain' }, shareId: 'plain1', nodes: [{ options: { id: 'a', text } }] }, guestCollaboratorId: sent, routeKey: 'plainkey', ...more })
const init = (at, id) => meteor.call('collaborators.init', at, { id, shareId: 'plain1', routeKey: 'plainkey' })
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

test('a guest\'s id is made from their secret, always the same, and is never taken for one', () => {
  const id = guestIdOf(GUEST)
  assert.match(id, /^g_[A-Za-z0-9_-]{32}$/)
  assert.equal(guestIdOf(GUEST), id)
  assert.notEqual(guestIdOf(STRANGER), id)
  // an id offered as one's own, and what is nearly a secret, name nobody
  for (const sent of [id, 'gs_short', `gs_${'!'.repeat(43)}`, '', null, undefined, 7, { $ne: null }, 'x'.repeat(129)]) assert.equal(guestIdOf(sent), null)
  // a browser's id from an earlier release is itself, until its day is over
  assert.equal(guestIdOf('1234567890'), '1234567890')
})

test('the browser keeps one secret for a day; an id from an earlier release first runs out', () => {
  const jar = new Map()
  const seen = []
  const cookies = { get: (name) => jar.get(name), set: (name, value, options) => { jar.set(name, value); seen.push(options) } }
  let made = 0
  const random = () => String((made += 1)).padStart(43, '0')
  const first = guestSecretFor({ cookies, name: 'c', random, secure: true })
  assert.ok(isGuestSecret(first))
  assert.equal(guestSecretFor({ cookies, name: 'c', random }), first, 'a reload and a second tab are the same guest')
  assert.deepEqual(seen, [{ expires: 1, sameSite: 'Lax', secure: true }])
  jar.set('c', '1234567890')
  assert.equal(guestSecretFor({ cookies, name: 'c', random }), '1234567890')
})

test('the server stores the guest\'s id, and their secret nowhere', async () => {
  const at = browser()
  assert.equal((await admit(at, GUEST)).allow, true)
  const details = await init(at, GUEST)
  assert.equal(details.relayRole, 'write')
  // the person the others count once: the same key at init and while they stay (refresh), by the guest's id
  assert.equal(details.personKey, personKeyFor({ visitorId: guestIdOf(GUEST), slate: 'plain1' }, KEYS.secretKey))
  await save(at, GUEST)
  await relaySeats.look()
  assert.equal((await db.guestViews.findOne({ slateId: 'plain' })).guestCollaboratorId, guestIdOf(GUEST))
  assert.equal((await db.slateEvents.findOne({ slateId: 'plain' })).actor.visitor, guestIdOf(GUEST), 'and the history names them by it')
  const all = JSON.stringify(await Promise.all(['guestViews', 'slates', 'slateEvents', 'relaySeats', 'auditEvents', 'collaboration', 'users'].map((name) => db[name].find({}).toArray())))
  assert.ok(all.includes(guestIdOf(GUEST)))
  assert.equal(all.includes(GUEST), false)
  assert.equal(JSON.stringify(details).includes(GUEST), false)
})

test('whatever a stranger sees of a guest does not make them that guest: not admitted, not saved, another person in the room', async () => {
  const at = browser()
  await admit(at, GUEST)
  const known = await init(at, GUEST)
  const thief = browser()
  assert.equal((await admit(thief, guestIdOf(GUEST))).allow, false)
  assert.equal(await why(save(thief, guestIdOf(GUEST))), 'save-denied')
  assert.notEqual((await init(thief, guestIdOf(GUEST))).relayRole, 'write')
  for (const seen of [guestIdOf(GUEST), known.personKey, '4021337']) assert.notEqual((await init(browser(), seen)).personKey, known.personKey)
  // and a save of the stranger's own is written as the stranger's
  await admit(thief, STRANGER)
  await save(thief, STRANGER, 'By the stranger')
  assert.deepEqual((await db.slateEvents.find({ slateId: 'plain' }).toArray()).map((row) => row.actor.visitor), [guestIdOf(STRANGER)])
})

test('the guest\'s Join is theirs: a stranger cannot use it up', async () => {
  const at = browser()
  await admit(at, GUEST, 'board')
  const thief = browser()
  await admit(thief, guestIdOf(GUEST), 'board')
  assert.equal(await why(meteor.call('creativeSlates.createGuest', thief, 'boardkey')), 'unavailable')
  const joined = await meteor.call('creativeSlates.createGuest', at, 'boardkey')
  assert.equal(typeof joined.token, 'string')
})

test('the offer to keep their edits stays the guest\'s, whatever strangers save', async () => {
  const at = browser()
  await admit(at, GUEST)
  assert.equal((await save(at, GUEST, 'Mine', { keepProof: PROOF, hasLocalEdit: true })).canKeep, true)
  for (const sent of [guestIdOf(GUEST), STRANGER]) {
    const thief = browser()
    await admit(thief, sent)
    await save(thief, sent, 'Theirs', { keepProof: 'd'.repeat(48), hasLocalEdit: true }).catch(() => {})
  }
  assert.equal(await meteor.call('slates.canKeepNativeEdit', at, 'plainkey', PROOF), true)
})

test('during a release: a guest a server of the version before admitted goes on here, their offer to keep included', async () => {
  // as that server wrote it: under what the browser sent
  const at = Date.now()
  await db.guestViews.insertOne({ _id: JSON.stringify(['guest', 'plain', GUEST, null]), guestCollaboratorId: GUEST, slateId: 'plain', userId: null, actualGuest: true,
    timestamp: at, passId: 'pass', passStartedAt: at })
  const guest = browser()
  assert.equal((await init(guest, GUEST)).relayRole, 'write')
  await save(guest, GUEST, 'Still here')
  assert.equal((await db.guestViews.findOne({ guestCollaboratorId: guestIdOf(GUEST) })).passId, 'pass')
  // the same by each of the ways in: let in again, and a save alone
  const row = (slateId, _id, visitor) => ({ _id, guestCollaboratorId: visitor, slateId, userId: null, actualGuest: true, timestamp: at, passId: 'before', passStartedAt: at })
  await db.guestViews.insertOne(row('board', 'b', STRANGER))
  await admit(browser(), STRANGER, 'board')
  assert.equal((await db.guestViews.findOne({ slateId: 'board', guestCollaboratorId: guestIdOf(STRANGER) })).passId, 'before')
  const other = `gs_${'C'.repeat(43)}`
  await db.guestViews.insertOne(row('plain', 'c', other))
  await save(browser(), other, 'By a save alone')
  assert.equal((await db.guestViews.findOne({ guestCollaboratorId: guestIdOf(other) })).passId, 'before')
  // an offer to keep that the other server recorded later comes along; a newer one here stays
  const set = (visitor, fields) => db.guestViews.updateOne({ slateId: 'plain', guestCollaboratorId: visitor }, { $set: fields })
  const offer = async () => (await db.guestViews.findOne({ slateId: 'plain', guestCollaboratorId: guestIdOf(GUEST) })).nativeEditProof
  await set(GUEST, { nativeEditProof: 'there', nativeEditKey: 'plainkey' })
  await carryAdmission(db.guestViews, GUEST)
  assert.equal(await offer(), 'there')
  await set(guestIdOf(GUEST), { nativeEditProof: 'here' })
  await carryAdmission(db.guestViews, GUEST)
  assert.equal(await offer(), 'here')
  // once: what this server knows of them since is not written over
  await db.guestViews.updateOne({ guestCollaboratorId: guestIdOf(GUEST) }, { $set: { joinedUserId: 'made' } })
  await carryAdmission(db.guestViews, GUEST)
  const own = await db.guestViews.find({ guestCollaboratorId: guestIdOf(GUEST) }).toArray()
  assert.deepEqual(own.map((row) => row.joinedUserId), ['made'])
})

test('a guest already on a slate, whose browser has an id from before, goes on as they were', async () => {
  const at = browser()
  assert.equal((await admit(at, '1234567890')).allow, true)
  assert.equal((await init(at, '1234567890')).relayRole, 'write')
  assert.equal((await save(at, '1234567890', 'Mine', { keepProof: PROOF, hasLocalEdit: true })).canKeep, true)
  assert.equal((await db.guestViews.findOne({ slateId: 'plain' })).guestCollaboratorId, '1234567890')
})

test('a guest\'s save refused for want of an admission: the page asks to be let in again and saves; one no longer let in is told', async () => {
  meteor.mock('imports/api/client/connectionWatch', { trackSave: (saving) => saving })
  const { default: saveSlateLite } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const page = (text) => ({ shareId: 'plain1', exportJSON: () => JSON.stringify({ options: { id: 'plain' }, shareId: 'plain1', nodes: [{ options: { id: 'a', text } }] }) })
  const words = async () => (await db.slates.findOne({ _id: 'plain' })).nodes[0].options.text
  assert.equal(await saveSlateLite({ slate: page('After a day'), routeKey: 'plainkey', guestCollaboratorId: GUEST }), true)
  assert.equal(await words(), 'After a day')
  await db.guestViews.deleteMany({})
  await db.slates.updateOne({ _id: 'plain' }, { $set: { options: { id: 'plain', name: 'Plain', isPrivate: true } } })
  assert.equal(await why(saveSlateLite({ slate: page('Too late'), routeKey: 'plainkey', guestCollaboratorId: GUEST })), 'save-denied')
  assert.equal(await words(), 'After a day')
})

test('a guest whose admission has gone (a day over, another server) gets it back with the next room token; a changed access stays changed', async () => {
  const { letInAgain, roomTokens } = await import('../web/app/imports/api/client/letInAgain.js')
  const at = browser()
  await admit(at, GUEST)
  const details = await init(at, GUEST)
  const roles = []
  const carried = []
  const next = roomTokens({
    role: details.relayRole,
    pass: details.wsParams.token,
    refresh: async (pass) => { const fresh = await meteor.call('collaborators.refresh', at, { id: GUEST, shareId: 'plain1', routeKey: 'plainkey', pass }); roles.push(fresh.relayRole); return fresh },
    carry: async (fresh, pass) => { carried.push([pass, fresh.wsParams?.token ?? null]) },
    again: () => letInAgain({ slateId: 'plain', guestCollaboratorId: GUEST }),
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
