// Owner-scoped Meteor methods, run as Meteor runs them (posture-1214 coverage P2-3: 22 method wrappers had no
// test naming them; the services under them were tested, the wrappers' own owner and argument checks were not).
// The same loader as meteor-admin-guards.test.mjs: every server file server/main.js imports, under
// scripts/meteor-stubs.mjs, with the working folder at web/app so the files that reach the exec runner ('run')
// load too (chatActions.run, canvasConversation.*). Each method is called as a signed-in stranger on another
// person's private slate, and signed out: it must refuse with its own code and write nothing; the owner gets
// past the check. Then behavior: presentation start, move and end on your own slate change the live session,
// and a stranger holding the presenter's own key is still refused; the workshop room, the icon credit record
// and the recent workshops are the owner's only.
// enterprise.status is not here: server/enterprise.js uses require() and does not load outside Meteor (its
// administrator check is a Permissions lookup in the method body).
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const server = join(root, 'web/app/server')
// server/exec/meteor.js finds the runner's 'run' package from the working folder outside Meteor.
process.chdir(join(root, 'web/app'))

meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`meteor-owner-guards: no network in this test (${String(url).slice(0, 80)})`) }
test.after(() => { globalThis.fetch = realFetch })

const mainSource = readFileSync(join(server, 'main.js'), 'utf8')
const specifiers = [...mainSource.matchAll(/^import\s+(?:[^'"]+\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)].map((m) => m[1])
const fileOf = (specifier) => {
  const base = join(server, specifier)
  for (const ext of ['', '.js', '.mjs', '/index.js', '/index.mjs']) if (existsSync(base + ext) && statSync(base + ext).isFile()) return base + ext
  return null
}
for (const specifier of specifiers) {
  const file = fileOf(specifier)
  if (file) await import(pathToFileURL(file).href).catch(() => {})
}

const { db } = meteor
const OWNER = 'member'
const STRANGER = 'stranger'
const call = (name, userId, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)

const NODES = [{ options: { id: 'a', text: 'First' } }, { options: { id: 'b', text: 'Second' } }]
const DECK = { name: 'Plan', viewpoints: [{ nodeIds: ['a'], narrative: 'First' }, { nodeIds: ['b'], narrative: 'Second' }] }
const WORKSHOP = { version: 1, title: 'Kickoff', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'todo' }] }
const RELEASE = { version: 1, kind: 'release-plan', title: 'Release', lanes: [{ id: 'now', label: 'Now', capacity: 5 }, { id: 'next', label: 'Next', capacity: 5 }], cards: [{ id: 'f1', label: 'Feature', laneId: 'now', points: 2 }] }
const KEY = 'A'.repeat(17)

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: OWNER, isAnonymous: false, profile: { firstName: 'Mo' }, emails: [{ address: 'mo@example.com', verified: true }] },
    { _id: STRANGER, isAnonymous: false, profile: { firstName: 'Sam' }, emails: [{ address: 'sam@example.com', verified: true }] },
  ])
  await db.slates.insertMany([
    // a drawing, a board (a workshop drawn by its own renderer) and a workshop room's slate, all private to the owner
    { _id: 'draw1', shareId: 'drawShare1', userId: OWNER, orgId: null, nodes: NODES, options: { name: 'Drawing', isPrivate: true } },
    { _id: 'board1', shareId: 'boardShare1', userId: OWNER, orgId: null, nodes: [], creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop: WORKSHOP } }, options: { name: 'Board', isPrivate: true } },
    { _id: 'room1', shareId: 'abcdef0123', userId: OWNER, orgId: null, workshop: WORKSHOP, options: { name: 'Room', isPrivate: true } },
    { _id: 'plan1', shareId: 'abcdef4567', userId: OWNER, orgId: null, workshop: RELEASE, options: { name: 'Plan', isPrivate: true } },
  ])
})

// name → [arguments, the stranger's refusal, the signed-out caller's refusal]. Each input passes the method's own
// argument checks, so the refusal is the owner check's and no other.
const OWNER_SCOPED = {
  'creativeSlates.startPresentation': [['drawShare1', DECK], 'unavailable', 'unavailable'],
  'creativeSlates.movePresentation': [['drawShare1', 'session', 'a'.repeat(64), 0, 0], 'unavailable', 'unavailable'],
  'creativeSlates.endPresentation': [['drawShare1', 'session', 'a'.repeat(64), 0], 'unavailable', 'unavailable'],
  'creativeSlates.reshape': [['boardShare1', 0, { spec: { kind: 'lanes' }, commands: ['add a lane'] }, null], 'unavailable', 'unavailable'],
  'creativeSlates.play': [['boardShare1', [{ rename: { title: 'Renamed' } }], null], 'unavailable', 'unavailable'],
  'nativeCanvas.preview': [['drawShare1', 'draw a box', [], null], 'unavailable', 'unavailable'],
  'nativeCanvas.keep': [['drawShare1', KEY], 'unavailable', 'unavailable'],
  'canvasConversation.preview': [['drawShare1', 'draw a box', [], null, null], 'unavailable', 'unavailable'],
  'canvasConversation.keep': [['drawShare1', KEY], 'unavailable', 'unavailable'],
  'voice.open': [[{ surface: 'voice.chat', shareId: 'drawShare1' }], 'slate-denied', 'sign-in'],
  'workshops.openRoom': [['abcdef0123'], 'unavailable', 'unavailable'],
  'workshops.undoReleaseMove': [['abcdef4567', 1], 'unavailable', 'unavailable'],
  'iconCredits.get': [[{ shareId: 'drawShare1' }], 'unavailable', 'unavailable'],
  'iconCredits.set': [[{ shareId: 'drawShare1', record: { created: true, deleted: false, sets: ['aws-icons'] } }], 'unavailable', 'unavailable'],
}

for (const [name, [args, stranger, signedOut]] of Object.entries(OWNER_SCOPED)) {
  test(`${name}: a stranger and a signed-out caller are refused on someone else's slate and nothing is written; the owner gets past`, { timeout: 20_000 }, async () => {
    if (name === 'workshops.undoReleaseMove') await call('workshops.openRoom', OWNER, 'abcdef4567')
    for (const [who, code] of [[STRANGER, stranger], [null, signedOut]]) {
      const before = meteor.snapshot()
      await assert.rejects(call(name, who, ...args), (error) => error?.error === code || assert.fail(`${name} as ${who ?? 'signed out'}: ${error?.error} ${error?.message}`))
      assert.equal(meteor.snapshot(), before, `${name} as ${who ?? 'a signed-out caller'} wrote to the database`)
    }
    let ownerError = null
    try { await call(name, OWNER, ...args) } catch (error) { ownerError = error }
    assert.notEqual(ownerError?.error, stranger, `${name} refused the owner the same way: ${ownerError?.message}`)
    if (name.startsWith('creativeSlates.') || name.startsWith('iconCredits.')) assert.notEqual(ownerError?.error, 'unavailable', `${name}: ${ownerError?.message}`)
  })
}

test('the methods this sweep names are all captured here (a renamed method fails this list)', () => {
  for (const name of [...Object.keys(OWNER_SCOPED), 'workshops.recent', 'classes.lookupCode', 'classes.signInOptions', 'classes.linkSchool', 'projects.openLink', 'chatActions.run', 'slates.canKeepNativeEdit', 'voice.status'])
    assert.ok(meteor.methods.has(name), name)
})

// ---------------------------------------------------------------- presentations: start, move, end
test('presentations: the owner starts, moves and ends a live session on their own slate; the slate holds each step', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  assert.match(started.controlKey, /^[a-f0-9]{64}$/)
  assert.deepEqual([started.step, started.revision], [-1, 0])
  let live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.equal(live.sessionId, started.sessionId)
  assert.deepEqual(live.deck.viewpoints.map((v) => v.nodeIds), [['a'], ['b']])
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK), { error: 'presenting' })

  const moved = await call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 1)
  assert.deepEqual([moved.step, moved.revision], [1, 1])
  live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.deepEqual([live.step, live.revision], [1, 1])
  // an old revision is stale; a step past the deck is refused; neither changes the slate
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 0), { error: 'stale' })
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 1, 7), { error: 'invalid-step' })
  assert.deepEqual((await db.slates.findOne({ _id: 'draw1' })).livePresentation.step, 1)

  assert.equal(await call('creativeSlates.endPresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 1), true)
  assert.equal((await db.slates.findOne({ _id: 'draw1' })).livePresentation, undefined)
})

test('presentations: a stranger holding the presenter\'s own session and key still cannot move or end it; an empty deck never starts', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  const before = meteor.snapshot()
  await assert.rejects(call('creativeSlates.movePresentation', STRANGER, 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.endPresentation', STRANGER, 'drawShare1', started.sessionId, started.controlKey, 0), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.startPresentation', STRANGER, 'drawShare1', DECK), { error: 'unavailable' })
  assert.equal(meteor.snapshot(), before)
  // the owner's key is the owner's: the session is still theirs to end
  assert.equal(await call('creativeSlates.endPresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0), true)
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'drawShare1', { viewpoints: [] }), { error: 'invalid-presentation' })
  await assert.rejects(call('creativeSlates.startPresentation', OWNER, 'bad/share', DECK), { error: 'unavailable' })
})

test('presentations: another editor leads nothing they did not start: the session follows the presenter\'s own key, bound to the presenter', async () => {
  await db.users.insertOne({ _id: 'coeditor', isAnonymous: false, profile: { firstName: 'Cy' }, emails: [{ address: 'cy@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'grant-coeditor', slateId: 'draw1', type: 'private', userId: 'coeditor', slateAccessPermissionId: 'EDIT' })
  assert.equal((await call('slates.open', 'coeditor', { shareId: 'drawShare1' }))?.accessLevel, 'EDIT')
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  // the session id every follower sees, with a key of their own; then the presenter's own key: both stale for them
  for (const key of ['b'.repeat(64), started.controlKey]) {
    await assert.rejects(call('creativeSlates.movePresentation', 'coeditor', 'drawShare1', started.sessionId, key, 0, 1), { error: 'stale' })
    await assert.rejects(call('creativeSlates.endPresentation', 'coeditor', 'drawShare1', started.sessionId, key, 0), { error: 'stale' })
  }
  await assert.rejects(call('creativeSlates.startPresentation', 'coeditor', 'drawShare1', DECK), { error: 'presenting' })
  const live = (await db.slates.findOne({ _id: 'draw1' })).livePresentation
  assert.deepEqual([live.step, live.revision, live.sessionId], [-1, 0, started.sessionId])
})

test('presentations: a session past its lease cannot be moved; a new one can start', async () => {
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  await db.slates.updateOne({ _id: 'draw1' }, { $set: { 'livePresentation.expiresAt': Date.now() - 1 } })
  await assert.rejects(call('creativeSlates.movePresentation', OWNER, 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'stale' })
  const again = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  assert.notEqual(again.sessionId, started.sessionId)
})

test('a person the owner shared the slate with to read (not edit) cannot lead its presentation or touch its icon credits', async () => {
  await db.users.insertOne({ _id: 'reader', isAnonymous: false, profile: { firstName: 'Rae' }, emails: [{ address: 'rae@example.com', verified: true }] })
  await db.slateAccess.insertOne({ _id: 'grant-reader', slateId: 'draw1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  const opened = await call('slates.open', 'reader', { shareId: 'drawShare1' })
  assert.equal(opened?.accessLevel, 'READ', 'the reader opens the slate to read it')
  const before = meteor.snapshot()
  await assert.rejects(call('creativeSlates.startPresentation', 'reader', 'drawShare1', DECK), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.get', 'reader', { shareId: 'drawShare1' }), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.set', 'reader', { shareId: 'drawShare1', record: { created: true, deleted: false, sets: ['aws-icons'] } }), { error: 'unavailable' })
  assert.equal(meteor.snapshot(), before)
  const started = await call('creativeSlates.startPresentation', OWNER, 'drawShare1', DECK)
  await assert.rejects(call('creativeSlates.movePresentation', 'reader', 'drawShare1', started.sessionId, started.controlKey, 0, 1), { error: 'unavailable' })
  await assert.rejects(call('creativeSlates.endPresentation', 'reader', 'drawShare1', started.sessionId, started.controlKey, 0), { error: 'unavailable' })
  assert.equal((await db.slates.findOne({ _id: 'draw1' })).livePresentation.step, -1)
})

// ---------------------------------------------------------------- workshops, icon credits
test('workshops.openRoom opens the owner\'s room once; workshops.recent lists only the caller\'s own workshops', async () => {
  assert.equal(await call('workshops.openRoom', OWNER, 'abcdef0123'), 'abcdef0123')
  const room = await db.workshopRooms.findOne({ _id: 'abcdef0123' })
  assert.deepEqual([room.ownerId, room.slateId, room.revision], [OWNER, 'room1', 0])
  assert.equal(await call('workshops.openRoom', OWNER, 'abcdef0123'), 'abcdef0123')
  assert.equal(await db.workshopRooms.countDocuments({}), 1)
  const mine = await call('workshops.recent', OWNER, 'lanes')
  assert.deepEqual(mine.map((row) => [row.shareId, row.live]), [['abcdef0123', true]])
  assert.deepEqual(await call('workshops.recent', STRANGER, 'lanes'), [])
  assert.deepEqual(await call('workshops.recent', null, 'lanes'), [])
})

test('iconCredits.set keeps the owner\'s legend record and iconCredits.get reads it back; a stranger reads and writes nothing', async () => {
  const record = { created: true, deleted: false, sets: ['aws-icons'] }
  assert.equal(await call('iconCredits.set', OWNER, { shareId: 'drawShare1', record }), true)
  const kept = await call('iconCredits.get', OWNER, { shareId: 'drawShare1' })
  assert.deepEqual([kept.created, kept.deleted, kept.sets], [true, false, ['aws-icons']])
  await assert.rejects(call('iconCredits.get', STRANGER, { shareId: 'drawShare1' }), { error: 'unavailable' })
  await assert.rejects(call('iconCredits.set', STRANGER, { shareId: 'drawShare1', record: { created: false, deleted: true, sets: [] } }), { error: 'unavailable' })
  assert.deepEqual((await call('iconCredits.get', OWNER, { shareId: 'drawShare1' })).deleted, false)
  // check() refuses a record of the wrong shape before any slate is read
  await assert.rejects(call('iconCredits.set', OWNER, { shareId: 'drawShare1', record: { created: 'yes' } }))
})

// ---------------------------------------------------------------- methods anyone may call: what they answer to whom
test('voice.status: signed out is told to sign in; a member is told what is missing; nothing is written', async () => {
  const before = meteor.snapshot()
  assert.deepEqual(await call('voice.status', null, { surface: 'voice.chat' }), { available: false, code: 'sign-in' })
  const member = await call('voice.status', STRANGER, { surface: 'voice.chat' })
  assert.equal(member.available, false)
  assert.equal(typeof member.code, 'string')
  assert.equal(meteor.snapshot(), before)
})

// What a run writes besides the rate window a click is counted in.
const withoutRateWindows = () => { const rows = JSON.parse(meteor.snapshot()); delete rows.apiRateWindows; return JSON.stringify(rows) }
test('chatActions.run: a card button runs only the card actions; a card action on someone else\'s slate is refused as that action refuses', async () => {
  const before = withoutRateWindows()
  for (const who of [STRANGER, OWNER, null]) await assert.rejects(call('chatActions.run', who, 'slates.delete', { shareId: 'drawShare1' }, {}), { error: 'forbidden' })
  await assert.rejects(call('chatActions.run', null, 'presentations.live.start', { shareId: 'drawShare1' }, {}), { error: 'unauthorized' })
  await assert.rejects(call('chatActions.run', STRANGER, 'presentations.live.start', { shareId: 'drawShare1' }, {}), { error: 'forbidden', reason: 'Slate not found or unavailable.' })
  assert.equal(withoutRateWindows(), before)
  // the owner gets past the slate check (the action then answers for itself: here, no presentation to present)
  let ownerError = null
  try { await call('chatActions.run', OWNER, 'presentations.live.start', { shareId: 'drawShare1' }, {}) } catch (error) { ownerError = error }
  assert.notEqual(ownerError?.reason, 'Slate not found or unavailable.', ownerError?.message)
})

test('classes.lookupCode, classes.linkSchool, classes.signInOptions, projects.openLink and slates.canKeepNativeEdit: nothing to anyone who holds nothing', async () => {
  const before = meteor.snapshot()
  for (const code of ['NOPE12', 'x'.repeat(21), 42]) await assert.rejects(call('classes.lookupCode', null, code), (error) => ['not_found', 'not-found'].includes(error.error) || assert.fail(`${code}: ${error.error}`))
  await assert.rejects(call('classes.linkSchool', null, 'sealed'), { error: 'unauthorized' })
  await assert.rejects(call('classes.linkSchool', STRANGER, 'sealed'), { error: 'expired' })
  assert.deepEqual(await call('classes.signInOptions', null), { providers: [] })
  for (const key of ['no-such-link', 42, null]) assert.equal(await call('projects.openLink', null, key) ?? null, null)
  assert.equal(await call('slates.canKeepNativeEdit', STRANGER, 'key', 'proof'), false)
  assert.equal(await call('slates.canKeepNativeEdit', null, 'key', 'proof'), false)
  assert.equal(meteor.snapshot(), before)
})
