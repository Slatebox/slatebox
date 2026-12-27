// A save that takes away all of a slate's notes, or most of them, keeps the slate as it was as a version for three days
// (server/slate-versions/emptied.mjs): seen by the slate's owner and its project's managers whoever took them away, put
// back on a slate with a board without touching the board, and never in the way of the save. On a real MongoDB, with the
// real save core, native save and versions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createSlateVersions, VERSION_WORDS } from '../web/app/server/slate-versions/core.mjs'
import { createEmptiedKeeper, EMPTIED, EMPTIED_LIMITS, tookMost } from '../web/app/server/slate-versions/emptied.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { emptiedFor } from '../web/app/server/slate-versions/emptied-for.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { cardIds, notesPutBack, withAnswersOf } from '../web/app/imports/api/common/notes-back.mjs'
import { isAnswersNote, questionsPrefix, resultsPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'
import specs from '../web/app/server/indexes/sweeps.mjs'

const note = (id, text = id) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const many = (count, from = 0) => Array.from({ length: count }, (_, i) => note(`n${i + from}`))
const took = (before, after, more = {}) => tookMost({ kind: 'saved', slate: { nodes: before }, set: { nodes: after, ...more } })
const board = (...cards) => ({ kind: 'workshop', version: 1, workshop: { title: 'Plan', lanes: [{ id: 'l1', title: 'To do' }], cards } })

test('all the notes, or at least five and half of them, and never a note that became a card', () => {
  assert.equal(took(many(1), []), true)
  assert.equal(took(many(8), []), true)
  assert.equal(took(many(8), many(4)), false, 'four of eight: fewer than five')
  assert.equal(took(many(10), many(5)), true, 'five of ten')
  assert.equal(took(many(12), many(7)), false, 'five of twelve: fewer than half')
  assert.equal(took(many(10), [...many(5), ...many(5, 50)]), true, 'as many new ones beside them: five are gone all the same')
  assert.equal(took([], []), false)
  assert.equal(tookMost({ kind: 'saved', slate: { nodes: many(9) }, set: { 'options.name': 'x' } }), false, 'a save that names no notes')
  assert.equal(tookMost({ kind: 'created', slate: { nodes: many(9) }, set: {} }), false)
  // the only note dropped on a lane, under its own id and under the card's
  assert.equal(took(many(1), [], { 'creative.model': board({ id: 'n0', laneId: 'l1' }) }), false)
  assert.equal(took(many(1), [], { 'boards.b2.model.workshop': board({ id: 'c', noteId: 'n0', laneId: 'l1' }).workshop }), false)
  assert.equal(took(many(8), [], { 'creative.model': board({ id: 'n0', laneId: 'l1' }) }), true, 'a board made of one of eight')
  // what people sent from their phones is no reason
  assert.equal(took([note(`${resultsPrefix('a1')}bar`), note(`${questionsPrefix('r1')}1`)], []), false)
  // nor a comment taken back, with the bubble it was on
  const bubble = { options: { id: 'bub', text: '?', isComment: true, startedBy: 'x' } }
  assert.equal(took([bubble], []), false)
  assert.equal(took([bubble, note('a')], [bubble]), true)
  assert.equal(isAnswersNote('rrnode_1'), false)
})

test('notes put back: no card twice, a note made since stays, and so do the answers that are there now', () => {
  const ids = (notes) => notes.map((one) => one.options.id)
  assert.deepEqual(ids(notesPutBack([note('b', 'now'), note('new')], [note('a'), note('b', 'then'), note('c')], cardIds([{ cards: [{ id: 'c' }] }]))), ['a', 'b', 'new'])
  assert.equal(notesPutBack([note('b', 'now')], [note('b', 'then')])[0].options.text, 'then')
  const answers = note(`${resultsPrefix('a1')}bar`)
  assert.deepEqual(ids(withAnswersOf([answers, note('new')], [note('a')])), ['a', answers.options.id])
})

test('on a real MongoDB', { skip: mongoUnavailable() }, async (t) => {
  const { db, close } = await openDatabase('slate_emptied_')
  t.after(close)
  const [slates, events, snapshots] = ['slates', 'events', 'slateSnapshots'].map((name) => db.collection(name))
  for (const [, keys, options] of specs.filter(([name]) => name === 'slateSnapshots')) await snapshots.createIndex(keys, options ?? {})
  let clock = Date.now()
  let kept = Promise.resolve()
  const errors = []
  const world = (stores = {}) => {
    const keep = createEmptiedKeeper({ snapshots, slates, now: () => clock, onError: (error) => errors.push(error.message), ...stores })
    return createSlateSaveCore({ slates, events, onWrite: (change) => { kept = keep(change) } })
  }
  const role = { value: null }
  const versionsOf = (saveCore) => createSlateVersions({
    saveCore, projectRoleOf: async () => role.value, projectCan: (one, right) => right === 'snapshotSlates' && one === 'manager',
    snapshots: {
      find: (query, { skip, limit }) => snapshots.find(query, { sort: { created: -1 }, skip, limit }).toArray(),
      count: (query) => snapshots.countDocuments(query), findOne: (query) => snapshots.findOne(query),
    },
  })
  const saveCore = world()
  const versions = versionsOf(saveCore)
  const owner = { kind: 'person', userId: 'owner' }
  const manager = { kind: 'person', userId: 'manager' }
  const read = (id) => slates.findOne({ _id: id })
  const texts = async (id) => (await read(id)).nodes.map((one) => one.options.text)
  const make = (id, nodes, more = {}) => slates.insertOne({ _id: id, shareId: `s-${id}`, userId: 'owner', revision: 1, lastSaved: 1, created: 1, nodes,
    options: { id, name: id, isPublic: true, accessKey: 'secret', searchText: ['x'], collabBaseline: { id }, containerStyle: { backgroundColor: '#fff' } }, ...more })
  // the page's save: what differs from what it knew
  const save = async (id, before, after, core = saveCore) => {
    const slate = (nodes) => ({ shareId: `s-${id}`, options: { id, name: id }, nodes })
    await saveNativeSlate({ slates, saveCore: core, access: db.collection('access'), guestViews: db.collection('guests'), denied: () => Error('denied'), slateAdmin: async () => null, now: clock },
      { _id: 'owner' }, { slate: slate(after), patch: savePatch(saveBaseOf(slate(before)), slate(after)) })
  }

  await t.test('emptied by a save: the owner and a manager see it and can put it back, an editor cannot', async () => {
    const notes = [note('a', 'one'), note('b', 'two'), note('c', 'three')]
    await make('plain', notes, { projectId: 'p' })
    await save('plain', notes, [])
    assert.equal(await kept, true)
    assert.deepEqual(await texts('plain'), [])
    const [row] = await snapshots.find({ slateId: 'plain' }).toArray()
    assert.deepEqual(Object.keys(row).sort(), ['_id', 'created', 'kept', 'slateId', 'snapshot'], 'it names nobody')
    assert.deepEqual([typeof row._id, row.kept], ['string', EMPTIED])
    assert.deepEqual(Object.keys(JSON.parse(row.snapshot).options).sort(), ['containerStyle', 'id', 'name'], 'no sharing, key or search fields')
    const stored = await read('plain')
    role.value = 'editor'
    await assert.rejects(versions.list(manager, stored), { status: 403 })
    role.value = 'manager'
    for (const who of [owner, manager]) assert.deepEqual((await versions.list(who, stored)).versions.map((one) => one.notes), [3])
    assert.equal((await versions.restore(manager, stored, { versionId: row._id })).notes, 3)
    assert.deepEqual(await texts('plain'), ['one', 'two', 'three'])
    assert.equal((await read('plain')).options.isPublic, true)
  })

  await t.test('beside a person\'s own versions, never another person\'s', async () => {
    await make('own', many(3))
    await snapshots.insertMany(['owner', 'other'].map((userId) => ({ _id: `own-${userId}`, slateId: 'own', userId, snapshot: JSON.stringify({ options: {}, nodes: many(1) }), created: new Date(clock - 1000) })))
    await save('own', many(3), [])
    await kept
    const { count, versions: list } = await versions.list(owner, await read('own'))
    assert.deepEqual([count, list.map((one) => one.notes)], [2, [3, 1]])
    await assert.rejects(versions.get(owner, await read('own'), { versionId: 'own-other' }), { status: 404 })
  })

  await t.test('on a slate with a board: the notes beside it come back, the board stays, a note that is a card now does not', async () => {
    const notes = [note('a', 'one'), note('b', 'two'), note('card', 'now a card')]
    const creative = { model: board({ id: 'k', laneId: 'l1', text: 'Card' }), revision: 4 }
    await make('board', notes, { creative })
    await assert.rejects(versions.list(owner, await read('board')), { status: 409, message: VERSION_WORDS.workshop })
    await snapshots.insertOne({ _id: 'undo', slateId: 'board', userId: 'owner', snapshot: JSON.stringify({ options: {}, nodes: [] }), created: new Date(clock) })
    await save('board', notes, [])
    await kept
    const moved = { ...creative, model: board({ id: 'k', laneId: 'l1', text: 'Card' }, { id: 'card', laneId: 'l1', text: 'now a card' }) }
    await slates.updateOne({ _id: 'board' }, { $set: { creative: moved, nodes: [note('later')], 'options.name': 'Renamed' } })
    const stored = await read('board')
    const { versions: list } = await versions.list(owner, stored)
    assert.deepEqual(list.map((one) => one.notes), [3], 'not the one an undo kept')
    await versions.restore(owner, stored, { versionId: list[0].versionId })
    const after = await read('board')
    assert.deepEqual([await texts('board'), after.creative, after.options.name], [['one', 'two', 'later'], moved, 'Renamed'])
    await assert.rejects(versions.restore(owner, after, { versionId: 'undo' }), { status: 404 })
  })

  await t.test('one a minute; the same slate emptied again keeps its version from now on; fifty at a time', async () => {
    await make('again', many(3))
    const count = () => snapshots.countDocuments({ slateId: 'again' })
    const empty = async (nodes) => { await slates.updateOne({ _id: 'again' }, { $set: { nodes } }); await save('again', nodes, []); return kept }
    assert.equal(await empty(many(3)), true)
    assert.equal(await empty(many(9)), false, 'within the minute')
    clock += EMPTIED_LIMITS.everyMs
    assert.equal(await empty(many(3)), true)
    assert.deepEqual([await count(), (await snapshots.findOne({ slateId: 'again' })).created.valueOf()], [1, clock])
    // one word in one of many notes is another slate: both stay
    await make('large', many(900))
    await save('large', many(900), [])
    await kept
    clock += EMPTIED_LIMITS.everyMs
    const reworded = many(900)
    reworded[7].options.text = 'new'
    await slates.updateOne({ _id: 'large' }, { $set: { nodes: reworded } })
    await save('large', reworded, [])
    assert.equal(await kept, true)
    assert.equal(await snapshots.countDocuments({ slateId: 'large' }), 2)
    await snapshots.insertMany(Array.from({ length: EMPTIED_LIMITS.most }, (_, i) => ({ _id: `old-${i}`, slateId: 'again', kept: EMPTIED, snapshot: '{}', created: new Date(clock - 1000 * (i + 1)) })))
    clock += EMPTIED_LIMITS.everyMs
    assert.equal(await empty(many(9, 40)), true)
    assert.equal(await count(), EMPTIED_LIMITS.most)
    assert.equal(await snapshots.countDocuments({ _id: 'old-0' }), 1, 'the oldest went')
  })

  await t.test('keeping never fails a save, and none waits for it', async () => {
    await make('fails', many(3))
    await save('fails', many(3), [], world({ snapshots: { findOne: async () => { throw new Error('no room') } } }))
    assert.equal(await kept, false)
    assert.deepEqual([await texts('fails'), errors.splice(0)], [[], ['no room']])
    await make('waits', many(3))
    await save('waits', many(3), [], world({ snapshots: { findOne: () => new Promise(() => {}) } }))
    assert.deepEqual(await texts('waits'), [])
  })

  await t.test('what people sent from their phones is not kept, and what is there now stays when the notes come back', async () => {
    const answers = note(`${resultsPrefix('a1')}bar`, 'Ann: yes')
    await make('room', [note('a', 'one'), answers])
    await save('room', [note('a', 'one'), answers], [answers])
    await kept
    const row = await snapshots.findOne({ slateId: 'room' })
    assert.doesNotMatch(row.snapshot, /Ann/)
    await versions.restore(owner, await read('room'), { versionId: row._id })
    assert.deepEqual(await texts('room'), ['one', 'Ann: yes'])
  })

  await t.test('deleted for good: its kept versions go with it, and one still being made does not stay', async () => {
    assert.ok(purgeSelectors({ _id: 'x' }).some((one) => one.collection === 'slateSnapshots' && one.selector.slateId === 'x'))
    await make('gone', many(3))
    const slow = { ...['findOne', 'updateOne', 'deleteOne', 'deleteMany', 'find'].reduce((all, name) => ({ ...all, [name]: (...args) => snapshots[name](...args) }), {}),
      insertOne: async (doc) => { await slates.deleteOne({ _id: 'gone' }); return snapshots.insertOne(doc) } }
    await save('gone', many(3), [], world({ snapshots: slow }))
    assert.equal(await kept, false)
    assert.equal(await snapshots.countDocuments({ slateId: 'gone' }), 0)
  })
})

test('who is told of them: no student account anywhere, nobody who joined a class on its slates, and nobody while that cannot be told', async () => {
  const people = { t: { teams: [{ orgId: 'x' }] }, s: { classroom: { student: true }, teams: [] }, j: { teams: [{ orgId: 'x', role: 'student' }] } }
  const told = (onClassSlate) => { const ask = emptiedFor({ findUser: async (id) => people[id], classSlates: { onClassSlate } }); return Promise.all(['t', 's', 'j', 'gone', null].map((id) => ask(id, { _id: 'one' }))) }
  assert.deepEqual(await told(async () => false), [true, false, true, false, false])
  assert.deepEqual(await told(async () => true), [true, false, false, false, false])
  assert.deepEqual(await told(async () => { throw new Error('no answer') }), [true, false, false, false, false])
})

test('the app keeps through its one save core, and its Versions panel reads the same versions', () => {
  const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(source('server/slate-save.js'), /const logSlateWrite = \(change\) => \{[^}]*?\n {2}keepEmptied\(change\)\n/)
  assert.equal(source('server/slate-save.js').match(/onWrite: logSlateWrite,/g).length, 2)
  assert.match(source('server/methods/slates.js'), /versionsSeenBy\(user\._id, opts\.slateId, hasWorkshop\(slate\), emptied\)/)
  assert.match(source('imports/ui/components/slate/SlateSnapshots.jsx'), /canRestore=\{manage && !boards\}/)
})
