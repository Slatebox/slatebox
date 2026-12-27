// What people erase on purpose comes back with no version (server/slate-versions/emptied.mjs, erased.mjs): each way
// there is, at the app's own doors, with the app's own save wiring (server/slate-save.js).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-emptied-erased.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { roomsWorld, roomWithSeats, SHARE } from './rooms-test-world.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
const wallet = await import('../web/app/server/methods/wallet.js')
meteor.mock('server/methods/wallet', { ...wallet, refundBalance: async () => {} })
await import('../web/app/server/methods/comments.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/users.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { slateSaveCore } = await import('../web/app/server/slate-save.js')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { createEmptiedKeeper } = await import('../web/app/server/slate-versions/emptied.mjs')
const { Meteor, db } = meteor
const DOORS = ['comments.', 'votes.', 'ideas.']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter((action) => DOORS.some((door) => action.id.startsWith(door))), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: ['slates:read', 'slates:write', 'slates:delete'],
}))
const note = (id, text = id) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const slate = (id, nodes, more = {}) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', sharingRevision: 1, revision: 1, nodes, options: { id, name: id, isPrivate: true }, ...more })
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
// (a version is kept beside the save, which waits for none)
const settled = () => new Promise((resolve) => { setTimeout(resolve, 60) })
const kept = async () => { await settled(); return db.slateSnapshots.find({ kept: 'emptied' }).toArray() }
const empty = (slateId) => slateSaveCore.save({ slateId, actor: { kind: 'person', userId: 'owner' }, source: 'autosave', build: () => ({ set: { nodes: [] } }) })

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany(['owner', 'other'].map((_id) => ({ _id, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id } })))
})

test('(the app keeps one here at all: a slate emptied by an ordinary save)', async () => {
  await db.slates.insertOne(slate('s1', [note('a', 'plain words')]))
  await empty('s1')
  assert.deepEqual((await kept()).map((row) => [row.slateId, /plain words/.test(row.snapshot)]), [['s1', true]])
})

test('a comment taken back: neither it nor its bubble, though the bubble was the slate\'s only note', async () => {
  await db.slates.insertOne(slate('s1', []))
  const { commentId } = await meteor.call('comments.start', as('owner'), { shareId: 'share-s1', x: 1, y: 1, text: 'my secret words' }, { idempotencyKey: 'one' })
  assert.equal((await db.slates.findOne({ _id: 's1' })).nodes.length, 1)
  await meteor.call('comments.remove', as('owner'), { shareId: 'share-s1', commentId })
  assert.equal((await db.slates.findOne({ _id: 's1' })).nodes.length, 0, 'the bubble went by a save')
  assert.deepEqual(await kept(), [])
  // and beside notes taken away by mistake: the bubble is there, never the words of its comment
  await db.slates.updateOne({ _id: 's1' }, { $set: { nodes: [note('a')] } })
  await meteor.call('comments.start', as('owner'), { shareId: 'share-s1', x: 1, y: 1, text: 'my secret words' }, { idempotencyKey: 'two' })
  await empty('s1')
  const rows = await kept()
  assert.equal(rows.length, 1)
  assert.doesNotMatch(rows[0].snapshot, /secret/)
})

test('a vote or a private round cleared: they are not on the slate, so no version has them', async () => {
  await db.slates.insertOne(slate('s1', [note('a')]))
  const before = await db.slates.findOne({ _id: 's1' })
  for (const door of ['votes.clear', 'ideas.clear']) await meteor.call(door, as('owner'), { shareId: 'share-s1' })
  assert.deepEqual((await db.slates.findOne({ _id: 's1' })).nodes, before.nodes)
  assert.deepEqual(await kept(), [])
})

test('answers from phones: the question taken off, the results deleted by hand, the questions people sent', async () => {
  const w = roomsWorld()
  const rows = []
  let last = Promise.resolve()
  const keep = createEmptiedKeeper({ slates: { findOne: async () => ({}) }, onError: (error) => { throw error }, now: () => rows.length * 100_000,
    snapshots: { findOne: async () => rows.at(-1) ?? null, insertOne: async (row) => { rows.push(row) }, find: () => ({ toArray: async () => [] }) } })
  w.deps.saveCore = createSlateSaveCore({ slates: w.slates, events: { insertOne: async () => {} }, now: () => w.clock.t, onWrite: (change) => { last = keep(change) } })
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 1, kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue'] } })
  const room = await roomWithSeats(w, 2)
  await w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId })
  for (const token of room.tokens) await w.rooms.respond(room.roomId, token, { activityId: ask.askId, response: { choices: [1] } })
  const { noteIds } = await w.run('rooms.reveal', { roomId: room.roomId })
  const question = await w.rooms.ask(room.roomId, room.tokens[0], 'Anna secret question?')
  await w.run('rooms.moderateQuestion', { roomId: room.roomId, questionId: question.id, status: 'shown' })
  await w.run('rooms.reveal', { roomId: room.roomId, what: 'questions' })
  const words = () => JSON.stringify(w.current().nodes)
  assert.ok(noteIds.length && noteIds.every((id) => words().includes(id)), 'the results are on the slate')
  assert.match(words(), /secret question/)
  // nothing on the slate but the room's own notes
  const own = w.current().nodes.filter((one) => /^r[arq]/.test(one.options.id))
  w.slates.docs.get('slate-1').nodes = structuredClone(own)
  await w.run('rooms.removeAsk', { shareId: SHARE, askId: ask.askId })
  await last
  assert.ok(rows.length, 'its card was the only ordinary note: a version is kept')
  await w.deps.saveCore.save({ slateId: 'slate-1', actor: { kind: 'person', userId: 'x' }, source: 'autosave', build: () => ({ set: { nodes: [] } }) })
  await last
  assert.equal(rows.length, 1, 'answers deleted by hand are no reason to keep one')
  const all = rows.map((row) => row.snapshot).join()
  assert.doesNotMatch(all, /secret/)
  assert.ok(noteIds.every((id) => !all.includes(id)), 'nor the results')
})

// The versions as their readers get them: the Versions panel, and Ask Slatebox, the API and agents (versions.get, versions.restore).
const { slateVersions } = await import('../web/app/server/slate-versions/meteor.js')
const OWNER = { kind: 'person', userId: 'owner' }
const inPanel = async (slateId) => (await meteor.call('slates.getSnapshots', as('owner'), { slateId, skip: 0, limit: 10 })).snaps
const now = (slateId) => db.slates.findOne({ _id: slateId })
const idsOf = (nodes) => nodes.map((one) => one.options.id).sort()

test('answers taken off: no version made at an undo while they were there shows them or brings them back', async () => {
  const answer = note('rrabc1234-1', 'Anna said blue'), question = note('rqabc1234-all', 'Anna secret question?')
  await db.slates.insertOne(slate('s1', [note('a', 'plain words'), answer, question]))
  const whole = JSON.stringify({ options: { id: 's1', name: 's1' }, nodes: (await now('s1')).nodes })
  await meteor.call('slates.createSnapshot', as('owner'), { slateId: 's1', snapshot: whole })
  // and one stored by the release before this one
  await db.slateSnapshots.insertOne({ _id: 'older', slateId: 's1', userId: 'owner', snapshot: whole, created: new Date() })
  await slateSaveCore.save({ slateId: 's1', actor: OWNER, source: 'autosave', build: () => ({ set: { nodes: [note('a', 'other words'), note('rrdef5678-1', 'asked again')] } }) })
  assert.doesNotMatch((await db.slateSnapshots.find({ _id: { $ne: 'older' } }).toArray()).map((row) => row.snapshot).join(), /Anna/, 'not stored')
  const shown = await inPanel('s1')
  assert.equal(shown.length, 2)
  for (const { _id, snapshot } of shown) {
    assert.match(snapshot, /plain words/)
    assert.doesNotMatch(snapshot, /Anna/, 'not in the panel')
    assert.doesNotMatch(JSON.stringify(await slateVersions.get(OWNER, await now('s1'), { versionId: _id })), /Anna/, 'not opened')
    await slateVersions.restore(OWNER, await now('s1'), { versionId: _id, emptied: true })
    const { nodes } = await now('s1')
    assert.match(JSON.stringify(nodes), /plain words/)
    assert.doesNotMatch(JSON.stringify(nodes), /Anna/, 'not brought back')
    assert.deepEqual(idsOf(nodes), ['a', 'rrdef5678-1'], 'the answers there now stay')
  }
})

test('a comment taken back: its bubble comes back with no version; the bubble of a comment that is still there does', async () => {
  await db.slates.insertOne(slate('s1', [note('a', 'plain words')]))
  const start = (text, key) => meteor.call('comments.start', as('owner'), { shareId: 'share-s1', x: 1, y: 1, text }, { idempotencyKey: key })
  const back = await start('my secret words', 'one'), stays = await start('please look', 'two')
  const { nodes } = await now('s1')
  assert.equal(nodes.length, 3)
  await meteor.call('slates.createSnapshot', as('owner'), { slateId: 's1', snapshot: JSON.stringify({ options: { id: 's1', name: 's1' }, nodes }) })
  await empty('s1')
  await settled()
  await meteor.call('comments.remove', as('owner'), { shareId: 'share-s1', commentId: back.commentId })
  const [{ nodeId }] = await db.comments.find({ slateId: 's1' }).toArray()
  assert.equal((await db.comments.find({ slateId: 's1' }).toArray()).length, 1)
  assert.ok(stays.commentId)
  const shown = await inPanel('s1')
  assert.deepEqual(shown.map((row) => row.kept ?? 'undo').sort(), ['emptied', 'undo'])
  for (const { _id, snapshot } of shown) {
    assert.deepEqual(idsOf(JSON.parse(snapshot).nodes), ['a', nodeId].sort())
    await slateVersions.restore(OWNER, await now('s1'), { versionId: _id, emptied: true })
    assert.deepEqual(idsOf((await now('s1')).nodes), ['a', nodeId].sort())
  }
})

test('an account deleted: the versions of its slates go with them, other people\'s stay', async () => {
  await db.slates.insertMany([slate('mine', [note('a', 'my words')]), slate('theirs', [note('b')], { userId: 'other' })])
  await empty('mine')
  await empty('theirs')
  assert.equal((await kept()).length, 2)
  assert.equal(await meteor.call('users.delete', as('owner')), true)
  assert.deepEqual((await kept()).map((row) => row.slateId), ['theirs'])
})

test('a class slate emptied: its teacher finds it in Versions; a student does not, also on a slate of their own, and is told of none', async () => {
  const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
  await db.organizations.insertOne({ _id: 'school', name: 'School' })
  await db.users.insertMany([
    { _id: 'teacher', orgId: 'school', isOrgOwner: true, teams: [team('school', { owner: true })] },
    { _id: 'pupil', orgId: 'school', teams: [team('school', { role: 'student' })], classroom: { student: true } },
    { _id: 'joined', orgId: 'own', teams: [team('own', { owner: true }), team('school', { role: 'student' })] },
  ])
  await db.projects.insertOne({ _id: 'class', orgId: 'school', ownerId: 'teacher', userId: 'teacher', rootId: 'class', ancestors: [], roster: { connectionId: 'c' } })
  const inClass = { projectId: 'class', orgId: 'school' }
  await db.slates.insertMany([
    { ...slate('teachers', [note('a')]), ...inClass, userId: 'teacher' },
    { ...slate('pupils', [note('a')]), ...inClass, userId: 'pupil' },
    { ...slate('joineds', [note('a')]), ...inClass, userId: 'joined' },
    { ...slate('home', [note('a')]), orgId: 'own', userId: 'joined' },
    { ...slate('board', [note('a')]), ...inClass, userId: 'pupil', creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: { title: 'Plan', lanes: [], cards: [] } } } },
  ])
  const all = ['teachers', 'pupils', 'joineds', 'home', 'board']
  await db.slateSnapshots.insertMany(all.map((slateId) => ({ _id: `e-${slateId}`, slateId, kept: 'emptied', gone: ['z'], snapshot: JSON.stringify({ options: {}, nodes: [note('z')] }), created: new Date() })))
  const sees = async (userId, slateId) => {
    const panel = await meteor.call('slates.getSnapshots', as(userId), { slateId, skip: 0, limit: 10 })
    const [mine, board] = [{ kind: 'person', userId }, await now(slateId)]
    const [listed, opened] = await Promise.all([slateVersions.list(mine, board).then((one) => one.count, () => 0), slateVersions.get(mine, board, { versionId: `e-${slateId}` }).then(() => true, () => false)])
    const back = await slateVersions.restore(mine, board, { versionId: `e-${slateId}`, emptied: true }).then(() => true, () => false)
    return [panel.snaps?.length ?? 0, panel.count ?? 0, panel.emptied === true, listed, opened, back]
  }
  const [nothing, it] = [[0, 0, false, 0, false, false], [1, 1, true, 1, true, true]]
  assert.deepEqual(await sees('teacher', 'teachers'), it)
  for (const [userId, slateId] of [['pupil', 'pupils'], ['pupil', 'board'], ['joined', 'joineds'], ['pupil', 'teachers']]) assert.deepEqual(await sees(userId, slateId), nothing, `${userId} ${slateId}`)
  assert.deepEqual(await sees('joined', 'home'), it, 'a slate outside the class of somebody with an account of their own')
})

test('a student empties a slate of their own outside a class: nothing is kept; in a class it is, for the teacher', async () => {
  await db.organizations.insertOne({ _id: 'school', name: 'School' })
  await db.users.insertOne({ _id: 'pupil', orgId: 'school', teams: [{ orgId: 'school', owner: false, role: 'student' }], classroom: { student: true } })
  await db.projects.insertOne({ _id: 'class', orgId: 'school', ownerId: 'teacher', userId: 'teacher', rootId: 'class', ancestors: [], roster: { connectionId: 'c' } })
  await db.slates.insertMany([{ ...slate('alone', [note('a')]), userId: 'pupil' }, { ...slate('inclass', [note('a')]), userId: 'pupil', projectId: 'class', orgId: 'school' }])
  await empty('alone')
  await empty('inclass')
  assert.deepEqual((await kept()).map((row) => row.slateId), ['inclass'])
})

test('the panel is told of the slate\'s board and its cards, so a note that is a card now is not counted', async () => {
  const model = { kind: 'workshop', version: 1, workshop: { title: 'Plan', lanes: [], cards: [{ id: 'k', noteId: 'a', laneId: 'l' }] } }
  await db.slates.insertMany([{ ...slate('s1', [note('a'), note('b')]), creative: { revision: 1, model } }, slate('s2', [note('a')])])
  const told = async (slateId) => { const { board, cards } = await meteor.call('slates.getSnapshots', as('owner'), { slateId, skip: 0, limit: 10 }); return [board, cards] }
  assert.deepEqual([await told('s1'), await told('s2')], [[true, ['k', 'a']], [false, []]])
})
