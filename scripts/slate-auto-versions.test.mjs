// While a slate is worked on the server keeps it as it was, once in ten minutes (server/slate-versions/auto.mjs): each
// version of the last three hours, then one an hour, for three days. On a real MongoDB, with the real save core and versions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createBeforeTrim } from '../web/app/server/slate-versions/before.mjs'
import { AUTO, AUTO_LIMITS, createAutoKeeper, versionsToDrop } from '../web/app/server/slate-versions/auto.mjs'
import { createEmptiedKeeper, EMPTIED } from '../web/app/server/slate-versions/emptied.mjs'
import { BEFORE, createSlateVersions } from '../web/app/server/slate-versions/core.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { resultsPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'
import specs from '../web/app/server/indexes/sweeps.mjs'
import { NOT_KNOWN, keepsVersions, publishKeptVersions } from '../web/app/imports/api/common/kept-versions-flag.mjs'
import { KEPT_VERSIONS_WORDS } from '../web/app/server/slate-versions/contract-words.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest, instructionsFor, listedTools, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { directoryTools } from '../web/app/server/mcp/directory.mjs'
import { matchFacilitationIntent as matchChatIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { startIntent } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const T0 = Date.UTC(2026, 11, 1, 8)
const note = (id, text = id) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const textsIn = (row) => JSON.parse(row.snapshot).nodes.map((one) => one.options.text)

// ---- what goes ----
const row = (at, more = {}) => ({ _id: `v${at}`, created: new Date(at), bytes: 1000, ...more })
const left = (rows, now) => { const drop = new Set(versionsToDrop(rows, now)); return rows.filter((one) => !drop.has(one._id)) }

test('worked on for three days without a pause: ten minutes apart for three hours, an hour apart before, all three days', () => {
  let rows = []
  for (let at = T0; at <= T0 + 72 * HOUR; at += 10 * MINUTE) {
    rows = left([...rows, row(at)], at)
    assert.ok(rows.length <= AUTO_LIMITS.most)
    const times = rows.map((one) => one.created.valueOf())
    // whenever someone looks, going back by up to three hours finds one no more than ten minutes away, and before that an hour
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i] - times[i - 1] <= (times[i - 1] > at - AUTO_LIMITS.allMs ? 10 * MINUTE : HOUR), `${new Date(times[i - 1]).toISOString()} at ${new Date(at).toISOString()}`)
  }
  const last = T0 + 72 * HOUR
  assert.equal(rows.filter((one) => last - one.created < AUTO_LIMITS.allMs).length, 18)
  assert.equal(rows.length, 18 + 69 + 1)
  assert.equal(rows[0].created.valueOf(), T0)
})

test('at a limit those between go first: three days back there still is one, and the newest hours and the third day keep most', () => {
  let rows = []
  const bytes = AUTO_LIMITS.bytes / 50 // (a slate of 500 notes is this large)
  for (let at = T0; at <= T0 + 72 * HOUR; at += 10 * MINUTE) {
    rows = left([...rows, row(at, { bytes })], at)
    assert.ok(rows.length <= 50)
    assert.equal(rows[0].created.valueOf(), T0, 'the oldest stays')
    assert.equal(rows.at(-1).created.valueOf(), at)
    for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].created - rows[i - 1].created <= 8 * HOUR)
  }
  assert.ok(rows.filter((one) => T0 + 72 * HOUR - one.created < AUTO_LIMITS.allMs).length >= 12)
  // three days as they come: one an hour everywhere, and room for 60
  const [last, hourly] = [T0 + 72 * HOUR, Array.from({ length: 73 }, (_, i) => row(T0 + i * HOUR, { bytes: AUTO_LIMITS.bytes / 60 }))]
  const ages = left(hourly, last).map((one) => (last - one.created) / HOUR)
  assert.equal(ages.length, 60)
  assert.equal(ages.filter((age) => age > 48).length, 24, 'every hour of the third day')
})

test('a working day a day, for three days: all of it is there, an hour apart', () => {
  let rows = []
  for (let day = 0; day < 3; day += 1) for (let at = T0 + day * 24 * HOUR; at < T0 + day * 24 * HOUR + 8 * HOUR; at += 10 * MINUTE) rows = left([...rows, row(at)], at)
  assert.equal(rows[0].created.valueOf(), T0)
  assert.equal(rows.length, 8 + 8 + 5 + 18)
})

test('too much text: the first and the last stay, and the newest always', () => {
  const bytes = AUTO_LIMITS.bytes / 4
  const rows = [0, 1, 2, 3, 4, 5].map((i) => row(T0 + i * MINUTE, { bytes }))
  const kept = left(rows, T0 + HOUR).map((one) => (one.created - T0) / MINUTE)
  assert.deepEqual([kept.length, kept[0], kept.at(-1)], [4, 0, 5])
  assert.deepEqual(left([row(T0, { bytes: AUTO_LIMITS.bytes * 2 })], T0).length, 1)
  assert.deepEqual(left([row(T0, { bytes: AUTO_LIMITS.bytes }), row(T0 + HOUR, { bytes: AUTO_LIMITS.bytes })], T0 + HOUR).map((one) => one._id), [`v${T0 + HOUR}`])
})

// ---- on a database ----
test('with a database', { skip: await mongoUnavailable() }, async (t) => {
  const { db, close } = await openDatabase()
  t.after(close)
  const snapshots = db.collection('slateSnapshots')
  const slates = db.collection('slates')
  for (const [name, key, options] of specs) if (name === 'slateSnapshots') await snapshots.createIndex(key, options ?? {})
  // two servers over one database: each has its own memory of which slates it looked after
  const world = async (nodes, more = {}) => {
    await snapshots.deleteMany({}); await slates.deleteMany({})
    await slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', revision: 1, nodes, options: { id: 's1', name: 'Plan' }, ...more.slate })
    const clock = { now: T0 }
    const errors = []
    const waits = []
    const server = () => {
      const given = { snapshots, slates, now: () => clock.now, onError: (error) => errors.push(error.message) }
      const auto = createAutoKeeper({ ...given, ...more.keeper })
      const emptied = createEmptiedKeeper(given)
      const core = createSlateSaveCore({ slates, events: db.collection('slateEvents'), now: () => clock.now, onWrite: (change) => { waits.push(emptied(change), auto(change)) } })
      const save = async (set, source = 'autosave') => { const saved = await core.save({ slateId: 's1', actor: { kind: 'person', userId: 'ben' }, source, build: () => ({ set }) }); await Promise.all(waits); return saved }
      return { auto, core, save }
    }
    return { clock, errors, server, waits, rows: () => snapshots.find({}).sort({ created: 1 }).toArray() }
  }

  await t.test('the first save in ten minutes keeps the slate as it was before it, with nobody\'s name; the next ones in them keep nothing', async () => {
    const w = await world([note('a', 'first')])
    const one = w.server()
    await one.save({ nodes: [note('a', 'second')] })
    await one.save({ nodes: [note('a', 'third')] })
    w.clock.now += MINUTE
    await one.save({ nodes: [note('a', 'fourth')] })
    let rows = await w.rows()
    assert.deepEqual(rows.map(textsIn), [['first']])
    assert.deepEqual([rows[0].kept, 'userId' in rows[0], rows[0].ownerId, rows[0].projectId, rows[0].notes, rows[0].bytes], [AUTO, false, 'ana', null, 1, Buffer.byteLength(rows[0].snapshot)])
    w.clock.now += 10 * MINUTE
    await one.save({ nodes: [note('a', 'fifth')] })
    rows = await w.rows()
    assert.deepEqual(rows.map(textsIn), [['first'], ['fourth']], 'as it was before the pause')
    assert.deepEqual(w.errors, [])
  })

  await t.test('one word on a large slate is a change; a save that changes nothing a version holds is none', async () => {
    const many = Array.from({ length: 1500 }, (_, i) => note(`n${i}`))
    const w = await world(many)
    const one = w.server()
    await one.save({ nodes: [...many.slice(1), note('n0', 'x')] })
    w.clock.now += 11 * MINUTE
    await one.save({ nodes: many })
    assert.equal((await w.rows()).length, 2)
    w.clock.now += 11 * MINUTE
    await one.save({ 'options.isPrivate': true })
    w.clock.now += 11 * MINUTE
    await one.save({ 'options.isPrivate': false })
    const rows = await w.rows()
    assert.equal(rows.length, 3)
    assert.equal(rows[2].created.valueOf(), w.clock.now, 'the version it is alike to stays for three days from now')
  })

  await t.test('within its ten minutes a slate looked after asks the database nothing more', async () => {
    let asked = 0
    const told = new Proxy(snapshots, { get: (of, name) => { asked += 1; const value = of[name]; return typeof value === 'function' ? value.bind(of) : value } })
    const w = await world([note('a')])
    const auto = createAutoKeeper({ snapshots: told, slates, now: () => w.clock.now })
    const change = { kind: 'saved', slate: { _id: 's1', nodes: [note('a')], options: {} }, set: { nodes: [note('a', 'b')] } }
    assert.equal(await auto(change), true)
    const before = asked
    assert.equal(await auto(change), false)
    assert.equal(asked, before)
  })

  await t.test('two servers saving at once keep one version', async () => {
    const w = await world([note('a')])
    const [one, two] = [w.server(), w.server()]
    await Promise.all([one.save({ nodes: [note('a', 'x')] }), two.save({ nodes: [note('a', 'y')] })])
    assert.equal((await w.rows()).length, 1)
    assert.deepEqual(w.errors, [])
    // one that comes later in these ten minutes makes no text and sends none
    const sent = []
    const told = new Proxy(snapshots, { get: (of, name) => { const value = of[name]; return typeof value === 'function' ? (...given) => { sent.push(name); return value.apply(of, given) } : value } })
    const late = createAutoKeeper({ snapshots: told, slates, now: () => w.clock.now })
    assert.equal(await late({ kind: 'saved', slate: { _id: 's1', nodes: [note('a', 'z')], options: {} }, set: { nodes: [note('a')] } }), false)
    assert.deepEqual(sent, ['findOne'])
  })

  await t.test('answers from phones and settings of its sharing are not in it; an empty slate is no version; one being emptied is kept once', async () => {
    const w = await world([note('a'), note(`${resultsPrefix('p1')}bar`, 'what a student said')], { slate: { options: { id: 's1', name: 'Plan', isPublic: true } } })
    const one = w.server()
    await one.save({ nodes: [note('a', 'x')] })
    let rows = await w.rows()
    assert.doesNotMatch(rows[0].snapshot, /student said|isPublic/)
    assert.equal(rows[0].notes, 1)
    w.clock.now += 11 * MINUTE
    await one.save({ nodes: [] })
    w.clock.now += 11 * MINUTE
    await one.save({ nodes: [note('b')] })
    rows = await w.rows()
    assert.deepEqual(rows.map((r) => [r.kept, textsIn(r)]), [[AUTO, ['a']], [EMPTIED, ['x']]])
  })

  await t.test('never in the way: a database that takes no version, a slate gone meanwhile', async () => {
    const w = await world([note('a')])
    const broken = { findOne: async () => null, insertOne: async () => { throw new Error('disk full') } }
    const told = []
    let tries = 0
    const auto = createAutoKeeper({ snapshots: { ...broken, insertOne: (doc) => { tries += 1; return broken.insertOne(doc) } }, slates, now: () => w.clock.now, onError: (error, id) => told.push([error.message, id]) })
    const change = { kind: 'saved', slate: { _id: 's1', nodes: [note('a')], options: {} }, set: { nodes: [note('a', 'b')] } }
    assert.equal(await auto(change), false)
    assert.equal(await auto(change), false)
    assert.deepEqual([tries, told.length], [1, 1], 'not at every save')
    w.clock.now += AUTO_LIMITS.againMs
    assert.equal(await auto(change), false)
    assert.deepEqual([tries, told], [2, [['disk full', 's1'], ['disk full', 's1']]], 'tried again a minute later')
    await slates.deleteMany({})
    assert.equal(await createAutoKeeper({ snapshots, slates, now: () => w.clock.now })(change), false)
    assert.equal(await snapshots.countDocuments({}), 0, 'nothing of a slate deleted for good')
    for (const odd of [undefined, {}, { kind: 'created', slate: change.slate }, { kind: 'saved', slate: { _id: 's1' }, set: {} }]) assert.equal(await auto(odd), false)
  })

  await t.test('a slate only a student could look back at, and a server\'s own rewriting of old slates keep none', async () => {
    for (const [more, source] of [[{ keeper: { seen: async () => false } }], [{}, 'migration'], [{}, 'import'], [{}, 'move']]) {
      const w = await world([note('a')], more)
      await w.server().save({ nodes: [note('a', 'x')] }, source)
      assert.deepEqual([(await w.rows()).length, w.errors], [0, []], JSON.stringify([more, source]))
    }
  })

  await t.test('ninety at most, whatever was kept before notes went or by somebody\'s undo', async () => {
    const w = await world([note('a')])
    const old = Array.from({ length: 95 }, (_, i) => ({ _id: `o${i}`, slateId: 's1', kept: AUTO, print: `p${i}`, bytes: 10, notes: 1, snapshot: '{}', created: new Date(T0 - (100 - i) * HOUR) }))
    await snapshots.insertMany([...old, { _id: 'e', slateId: 's1', kept: EMPTIED, snapshot: '{}', created: new Date(T0 - 71 * HOUR) }, { _id: 'u', slateId: 's1', userId: 'ana', snapshot: '{}', created: new Date(T0 - 71 * HOUR) }])
    await w.server().save({ nodes: [note('a', 'x')] })
    assert.equal(await snapshots.countDocuments({ kept: AUTO }), AUTO_LIMITS.most)
    assert.equal(await snapshots.countDocuments({ _id: { $in: ['e', 'u'] } }), 2)
  })

  await t.test('the owner and a project\'s manager list and restore them, whole; a student who owns the slate is not told of them', async () => {
    const w = await world([note('a', 'one'), note('b', 'two')], { slate: { projectId: 'p' } })
    const one = w.server()
    await one.save({ nodes: [note('a', 'changed'), note('c', 'new')] })
    let read = 0
    const versions = createSlateVersions({
      snapshots: {
        find: (query, { skip, limit }) => snapshots.find(query, { sort: { created: -1 }, skip, limit, projection: { created: 1, notes: 1 } }).toArray(),
        count: (query) => snapshots.countDocuments(query), findOne: (query) => { read += 1; return snapshots.findOne(query) }, keep: (row) => snapshots.insertOne(row),
      },
      emptiedFor: async (userId) => userId !== 'student',
      projectRoleOf: async (_, who) => (who.userId === 'ben' ? 'editor' : 'manager'), projectCan: (role) => role === 'manager', saveCore: one.core,
    })
    const slate = () => slates.findOne({ _id: 's1' })
    for (const [userId, count] of [['ana', 1], ['mia', 1], ['student', 0]]) assert.equal((await versions.list({ userId }, await slate(), {})).count, count, userId)
    await assert.rejects(async () => versions.list({ userId: 'ben' }, await slate(), {}), { code: 'forbidden' })
    const { versions: [{ versionId, notes }] } = await versions.list({ userId: 'ana' }, await slate(), {})
    assert.deepEqual([notes, read], [2, 0], 'a list reads no version whole')
    await assert.rejects(async () => versions.restore({ kind: 'person', userId: 'student' }, await slate(), { versionId }), { code: 'version_not_found' })
    await versions.restore({ kind: 'person', userId: 'ana' }, await slate(), { versionId })
    assert.deepEqual((await slate()).nodes.map((n) => n.options.text), ['one', 'two'])
  })

  // whoever may look after the slate, told of its versions; `see`: what the service is given besides
  const service = (w, see = {}, keep = (row) => snapshots.replaceOne({ _id: row._id }, row, { upsert: true })) => createSlateVersions({
    snapshots: {
      find: (query, { skip, limit }) => snapshots.find(query, { sort: { created: -1 }, skip, limit, projection: { created: 1, notes: 1 } }).toArray(),
      count: (query) => snapshots.countDocuments(query), findOne: (query) => snapshots.findOne(query),
      keep, drop: (_id) => snapshots.deleteOne({ _id }), trim: createBeforeTrim({ snapshots, kept: BEFORE }),
    },
    projectRoleOf: async () => 'manager', projectCan: () => true, saveCore: w.server().core, now: () => w.clock.now, ...see,
  })
  const stored = () => slates.findOne({ _id: 's1' })
  const words = async () => (await stored()).nodes.map((n) => n.options.text)
  const ANA = { kind: 'person', userId: 'ana' }

  await t.test('who takes a slate over does not read what was there before: another owner, another project; its owner does', async () => {
    const w = await world([note('a', 'one'), note('b', 'a private word')])
    await w.server().save({ nodes: [note('a', 'one')] })
    const seen = async (userId, set) => { await slates.updateOne({ _id: 's1' }, { $set: set }); return (await service(w).list({ userId }, await stored()).catch(() => ({ count: 'refused' }))).count }
    assert.equal(await seen('ana', {}), 1)
    assert.equal(await seen('mia', { projectId: 'p' }), 0, 'a manager of the project it was moved into')
    assert.equal(await seen('ana', { projectId: 'p' }), 1, 'its owner, wherever it is')
    assert.equal(await seen('new', { projectId: null, userId: 'new' }), 0, 'its next owner')
    assert.equal(await seen('new', { projectId: 'p' }), 0)
    // from now on there are versions of the new place
    w.clock.now += 11 * MINUTE
    await w.server().save({ nodes: [note('a', 'two')] })
    assert.equal(await seen('mia', {}), 1)
  })

  await t.test('before any restore what stands there is kept for whoever restored, whatever the kind; three stay; if it cannot be kept, nothing is restored', async () => {
    const w = await world([note('a', 'one'), note('b', 'two')], { slate: { projectId: 'p' } })
    await w.server().save({ nodes: [note('a', 'an hour of work')] })
    const [auto] = (await w.rows()).filter((row) => row.kept === AUTO)
    await snapshots.deleteMany({ kept: EMPTIED })
    await snapshots.insertMany([{ _id: 'mine', slateId: 's1', userId: 'ana', snapshot: JSON.stringify({ options: { name: 'Plan' }, nodes: [note('z', 'mine')] }), created: new Date(T0) },
      { _id: 'gone', slateId: 's1', kept: EMPTIED, gone: ['b'], snapshot: auto.snapshot, created: new Date(T0) }])
    const before = () => snapshots.find({ kept: BEFORE }).sort({ created: 1 }).toArray()
    await assert.rejects(async () => service(w, {}, async () => { throw new Error('disk full') }).restore(ANA, await stored(), { versionId: auto._id }), { status: 503, code: 'version_not_kept' })
    assert.deepEqual(await words(), ['an hour of work'])
    // (an agent too, also of what Slatebox saved)
    for (const [who, versionId, now] of [[{ kind: 'agent', userId: 'ana' }, auto._id, ['one', 'two']], [ANA, 'mine', ['mine']], [ANA, 'gone', ['two', 'mine']]]) {
      const was = await words()
      w.clock.now += 1000
      await service(w).restore(who, await stored(), { versionId })
      assert.deepEqual(await words(), now)
      const last = (await before()).at(-1)
      assert.deepEqual([textsIn(last), last.notes, last.bytes, last.userId], [was, was.length, Buffer.byteLength(last.snapshot), 'ana'])
    }
    const [first] = await before()
    for (let i = 0; i < 4; i += 1) { w.clock.now += 1000; await service(w).restore(ANA, await stored(), { versionId: i % 2 ? auto._id : first._id }) }
    assert.deepEqual(await words(), ['one', 'two'])
    assert.deepEqual([(await before()).length, (await before())[0]._id], [3, first._id])
    // the owner's own restore is not saved a second time by Slatebox; a manager's is, for the owner
    const saved = () => snapshots.countDocuments({ kept: AUTO })
    w.clock.now += 11 * MINUTE
    await w.server().save({ nodes: [note('a', 'since'), note('b', 'two')] })
    // (each leaves the notes there: a restore that takes them away is kept as one that did)
    for (const [_id, userId] of [['anas', 'ana'], ['mias', 'mia']]) await snapshots.insertOne({ _id, slateId: 's1', userId, snapshot: JSON.stringify({ options: {}, nodes: [note('a'), note('b'), note(userId)] }), created: new Date(T0) })
    for (const [who, versionId, more] of [[ANA, 'anas', 0], [{ kind: 'person', userId: 'mia' }, 'mias', 1]]) {
      w.clock.now += 11 * MINUTE
      const had = await saved()
      await service(w).restore(who, await stored(), { versionId })
      await Promise.all(w.waits)
      assert.equal(await saved() - had, more, who.userId)
    }
    // neither limit counts the other's
    const kept = (await before()).length
    await snapshots.insertMany(Array.from({ length: 95 }, (_, i) => ({ _id: `o${i}`, slateId: 's1', kept: AUTO, bytes: 1, print: `p${i}`, created: new Date(T0 - (100 - i) * HOUR) })))
    for (const text of ['x', 'y']) { w.clock.now += 11 * MINUTE; await w.server().save({ nodes: [note('a', text)] }) }
    assert.deepEqual([await saved(), (await before()).length], [AUTO_LIMITS.most, kept])
  })

  const board = (...cards) => ({ creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: { title: 'Plan', lanes: [{ id: 'l1', title: 'To do' }], cards: cards.map((id) => ({ id, laneId: 'l1', text: id })) } } } })
  const line = (from, to) => ({ id: `${from}-${to}`, parentId: from, childId: to })
  const lined = (one, ...to) => ({ ...one, relationships: { associations: to.map((id) => line(one.options.id, id)) } })

  await t.test('beside a board: one wiped note is kept, and put back come only the notes and lines beside it, never its cards', async () => {
    const [a, b, c] = [lined(note('a', 'one'), 'b', 'c', 'card-k'), note('b', 'two'), note('c', 'three')]
    const w = await world([a, b, c], { slate: board('k', 'out') })
    const one = w.server()
    await one.save({ nodes: [a, note('b', ''), c] })
    const [row] = await w.rows()
    assert.deepEqual([textsIn(row), row.notes, row.cards], [['one', 'two', 'three'], 3, ['k', 'out']])
    // meanwhile: c became a card, the card `out` a note, a note came, the board was renamed
    const now = board('k', 'c', 'late')
    now.creative.model.workshop.title = 'Renamed'
    await slates.updateOne({ _id: 's1' }, { $set: { ...now, nodes: [note('a', 'x'), note('b', ''), note('out', 'was a card'), note('new')], 'options.name': 'Renamed' } })
    assert.deepEqual((await service(w).list(ANA, await stored())).versions.map((v) => v.versionId), [row._id])
    await service(w).restore(ANA, await stored(), { versionId: row._id })
    const after = await stored()
    assert.deepEqual([await words(), after.creative, after.options.name], [['one', 'two', 'was a card'], now.creative, 'Renamed'])
    assert.deepEqual(after.nodes[0].relationships.associations.map(({ childId }) => childId), ['b', 'card-k'], 'no line to a note that is a card now')
    const [before] = await snapshots.find({ kept: BEFORE }).toArray()
    assert.deepEqual([before.cards, textsIn(before)], [['k', 'c', 'late'], ['x', '', 'was a card', 'new']])
    await service(w).restore(ANA, await stored(), { versionId: before._id })
    assert.deepEqual([await words(), (await stored()).creative], [['x', '', 'was a card', 'new'], now.creative], 'and back')
  })

  await t.test('no signed-off version on a slate with a board, and nothing on one that got its board meanwhile', async () => {
    const w = await world([note('a', 'one')])
    await w.server().save({ nodes: [note('a', 'two')] })
    const [{ _id: versionId }] = await w.rows()
    const read = await stored()
    await slates.updateOne({ _id: 's1' }, { $set: board('k') })
    const was = await stored()
    for (const [slate, which] of [[was, { signed: { options: {}, nodes: [note('a', 'signed')] } }], [read, { versionId }]]) await assert.rejects(async () => service(w).restore(ANA, slate, which), { status: 409, code: 'workshop_slate' })
    assert.deepEqual([await stored(), await snapshots.countDocuments({ kept: BEFORE })], [was, 0])
  })

  await t.test('a slate keeps showing its versions once a board is on it; a board with nothing beside it has none', async () => {
    const w = await world([note('a', 'one'), note('k', 'becomes a card')])
    await w.server().save({ nodes: [note('a', 'two'), note('k', 'becomes a card')] })
    await slates.updateOne({ _id: 's1' }, { $set: { ...board('k'), nodes: [note('a', 'two')] } })
    const { versions: [version] } = await service(w).list(ANA, await stored())
    await service(w).restore(ANA, await stored(), { versionId: version.versionId })
    assert.deepEqual(await words(), ['one'])
    const bare = await world([], { slate: board('k') })
    await bare.server().save(board('k', 'l'))
    assert.deepEqual([(await bare.rows()).length, bare.errors], [0, []])
  })

  await t.test('a version too large for a row is looked at once in ten minutes, and nothing is said of it', async () => {
    const w = await world([note('a', 'あ'.repeat(5_500_000))]) // (three bytes a letter: 16.5 MB)
    await slates.updateOne({ _id: 's1' }, { $set: { nodes: [note('a')] } })
    const big = { kind: 'saved', slate: { _id: 's1', userId: 'ana', nodes: [note('a', 'あ'.repeat(5_500_000))], options: {} }, set: { nodes: [note('a')] } }
    let looked = 0
    const auto = createAutoKeeper({ snapshots, slates, now: () => w.clock.now, onError: (error) => w.errors.push(error.message), seen: async () => { looked += 1; return true } })
    for (let i = 0; i < 3; i += 1) assert.equal(await auto(big), false)
    assert.deepEqual([looked, await snapshots.countDocuments({}), w.errors], [1, 0, []])
  })

  await t.test('an undo\'s version counts its notes when it is listed, and is its person\'s alone', async () => {
    await world([note('a')])
    await snapshots.insertOne({ _id: 'u1', slateId: 's1', userId: 'ana', snapshot: JSON.stringify({ options: {}, nodes: [note('a'), note('b')] }), created: new Date(T0) })
    let whole = 0
    const versions = createSlateVersions({
      snapshots: {
        find: (query) => snapshots.find(query, { projection: { created: 1, notes: 1 } }).toArray(),
        count: (query) => snapshots.countDocuments(query), findOne: (query) => { whole += 1; return snapshots.findOne(query) },
      },
      projectRoleOf: async () => 'manager', projectCan: () => true, saveCore: null,
    })
    const slate = await slates.findOne({ _id: 's1' })
    assert.deepEqual((await versions.list({ userId: 'ana' }, { ...slate, projectId: 'p' })).versions.map((v) => v.notes), [2])
    assert.equal(whole, 1)
    assert.equal((await versions.list({ userId: 'mia' }, { ...slate, projectId: 'p' })).count, 0)
  })

  await t.test('versions go with their slate', () => {
    assert.ok(purgeSelectors({ _id: 's1' }).some((one) => one.collection === 'slateSnapshots' && one.selector.slateId === 's1' && Object.keys(one.selector).length === 1))
  })
})

test('the app keeps them through its save log, unless the operator turned that off', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('server/slate-save.js'), /keepEmptied\(change\)\n\s+if \(keepsVersions\(Meteor\.settings\)\) keepAuto\(change\)/)
  assert.equal(read('server/slate-save.js').match(/keepAuto\(/g).length, 1)
  assert.match(read('server/slate-save.js'), /createAutoKeeper\(\{[^}]*\bseen,/)
  assert.match(read('server/slate-versions/meteor.js'), /limit, projection: \{ created: 1, notes: 1 \}/)
  assert.match(read('server/slate-versions/meteor.js'), /\npublishKeptVersions\(Meteor\.settings\)\n/, 'its pages are told')
  assert.equal(JSON.parse(read('settings.example.json')).slateVersions.on, true)
})

test('the switch: off by slateVersions false or { on: false }; on where nothing is said, and where it is not understood, with a line in the log', () => {
  const start = (settings) => { const lines = [], page = settings.public ??= {}; publishKeptVersions(settings, (line) => lines.push(line)); return [keepsVersions(settings), keepsVersions({ public: page }), lines] }
  const off = [false, { on: false }, 'false', 'off', 0, { on: 'false' }, { on: ' Off ' }, { on: 0 }, { '//': 'a remark', on: false }, { off: true }, { enabled: false }, { disabled: 'yes' }]
  const on = [undefined, null, {}, { on: true }, true, { on: 'true' }, { on: null }, { on: '' }, { '//': 'a remark' }, { off: false }, { enabled: true }]
  const unclear = ['nonsense', { on: 'maybe' }, { on: {} }, 7, { off: 'maybe' }, { of: true }]
  for (const [values, want] of [[off, [false, false, []]], [on, [true, true, []]], [unclear, [true, true, [NOT_KNOWN]]]]) {
    for (const value of values) for (const settings of [{ slateVersions: value }, { public: { slateVersions: value } }]) assert.deepEqual(start(structuredClone(settings)), want, JSON.stringify(settings))
  }
  assert.deepEqual(start({}), [true, true, []])
  assert.deepEqual(start({ slateVersions: false, public: { slateVersions: { on: true } } }), [false, false, []], 'the server\'s own word first')
  assert.deepEqual(start({ slateVersions: false, public: { slateVersions: 'x' } }), [false, false, []], 'no line that says they are kept where they are not')
  // the line tells the very forms that turn it off, and so do the README and the changelog
  const repo = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  for (const [text, forms] of [[NOT_KNOWN, ['"slateVersions": false', '"slateVersions": { "on": false }']], [repo('CHANGELOG.md'), ['"slateVersions": false', '"slateVersions": { "on": false }']], [repo('self-host/README.md'), ['{"slateVersions":false}', '{"slateVersions":{"on":false}}']]]) {
    for (const form of forms) { assert.ok(text.includes(form), form); assert.equal(keepsVersions(JSON.parse(form.startsWith('{') ? form : `{${form}}`)), false) }
  }
})

// (every word of it, wherever a person or an agent reads one)
const OF_IT = /automatic|by itself|every ten minutes|while (you|the slate|a slate|people) (is |are )?work|Slatebox (keeps|kept|saves)/
test('the contract and the changelog tell of it; turned off, the actions say no word of it, and the lists are the same either way', () => {
  const surface = (keptVersions) => { const registry = createAppRegistry({ keptVersions }); const manifest = buildClientManifest(registry); return { registry, manifest, tools: renderExecTool(manifest) } }
  const [off, on, own] = [surface(false), surface(true), surface()]
  const said = ({ registry }) => registry.list().filter(({ id }) => id.startsWith('versions.')).map(({ description }) => description)
  assert.deepEqual([said(off).length, said(off).filter((text) => OF_IT.test(text)), said(own)], [4, [], said(on)])
  assert.equal(said(on).filter((text) => OF_IT.test(text)).length, 1)
  for (const words of [said(on), said(off)]) assert.match(words.join(' '), /\(up to three for each person\)[^]*kept as a version first[^]*\(503 version_not_kept\)/)
  for (const [id, pairs] of Object.entries(KEPT_VERSIONS_WORDS)) {
    const { description } = off.registry.get(id)
    for (const [here, there] of pairs) assert.deepEqual([description.split(here).length, on.registry.get(id).description.split(there).length], [2, 2], `${id}: ${here}`)
  }
  const lists = ({ tools }) => JSON.stringify([...['core', 'all', 'off'].map((typed) => [listedTools(tools, { typed }), instructionsFor(tools, typed)]), directoryTools(tools).map(({ served }) => served)])
  assert.equal(lists(on), lists(off), 'the listed tools say the same on every server')
  const repo = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const upcoming = repo('CHANGELOG.md').split(/^## \[/m)[1].split(/^- /m).filter((one) => /version/i.test(one) && /slate/i.test(one))
  assert.ok(upcoming.length)
  assert.equal(upcoming.filter((one) => /saves earlier versions by itself[^]*Every ten minutes[^]*for three days/.test(one)).length, 1)
  for (const path of ['packages/slatebox-mcp/generated/slatebox.d.ts', 'web/app/server/actions/generated/openapi.json']) for (const text of [/every ten minutes; after/, /kept as a version first/]) assert.match(repo(path), text, path)
})

test('Ask Slatebox asks before it restores, and on a slate with a board says what stays', async () => {
  const versions = [{ versionId: 'v1', created: new Date(T0).toISOString(), notes: 2 }]
  const words = async (more) => (await startIntent(matchChatIntent('go back to the previous version'), { shareId: 's1', now: () => new Date(T0), slate: { name: 'Plan', nodes: [] }, call: async () => ({ versions, ...more }) })).card.words
  assert.match(await words({}), /^The slate's notes and settings go back to how they were .*\(2 notes\)\. The version there now is kept/)
  assert.match(await words({ changes: [] }), /^The notes beside the board go back to how they were .*\(2 notes\), and the board stays as it is\. The version there now is kept/)
})

test('Ask Slatebox and the Versions panel tell of it, and say no word where it is off', async () => {
  const had = globalThis.Meteor
  const asked = async (settings) => {
    globalThis.Meteor = { ...had, settings }
    try { return (await startIntent(matchChatIntent('show versions'), { shareId: 's1', now: () => new Date(T0), slate: { name: 'Plan', nodes: [] }, call: async () => ({ versions: [] }) })).reply } finally { if (had) globalThis.Meteor = had; else delete globalThis.Meteor }
  }
  assert.doesNotMatch(await asked({ public: { slateVersions: { on: false } } }), OF_IT)
  for (const settings of [{ public: {} }, { public: { slateVersions: { on: true } } }]) assert.match(await asked(settings), /Slatebox saves versions while a slate is worked on, for three days\./)
  const panel = readFileSync(new URL('../web/app/imports/ui/components/slate/SlateSnapshots.jsx', import.meta.url), 'utf8')
  const about = panel.slice(panel.indexOf('const aboutTab = '), panel.indexOf('const DialogTitle'))
  const [on, off] = ['if (keepsVersionsHere()) return ', 'return `A version is kept for three days when you undo, redo or restore. ${back} One is also'].map((from) => { assert.equal(about.split(from).length, 2, from); return about.slice(about.indexOf(from)).split('\n')[0] })
  assert.match(on, /Saved automatically while you work, for three days\./)
  assert.doesNotMatch(about.replace(on, ''), OF_IT)
  assert.doesNotMatch(off, OF_IT)
  assert.equal(panel.split('Saved automatically').length, 2)
})
