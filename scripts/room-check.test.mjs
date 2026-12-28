// What a page's live room drew from before an agent's edit: the stored values are shown and stay stored. The server's half
// (server/replaced-values.mjs, methods/native-slate-save.mjs) on a real MongoDB, the page's (client/roomCheck.mjs) on a
// stand-in canvas.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createReplacedValues, runsThatReplaced, uncheckedPatch } from '../web/app/server/replaced-values.mjs'
import { patchOnto, restoredMarker } from '../web/app/server/common/older-page-saves.mjs'
import slateApiIndexes from '../web/app/server/indexes/slate-api.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { checkRoom, roomJoined } from '../web/app/imports/api/client/roomCheck.mjs'
import { baseWith, checkedOf, differing, withValues } from '../web/app/imports/api/common/room-check.mjs'
import { followEdits } from '../web/app/imports/api/common/own-words.mjs'
import { memoryBackend, offlineSlates } from '../web/app/imports/api/common/offline-slates.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'

const masterKey = Buffer.alloc(32, 7)
const note = (id, text, more = {}) => ({ options: { id, text, xPos: 10, yPos: 10, ...more }, relationships: { associations: [] } })
const doc = (...nodes) => ({ options: { id: 's1', name: 'Plan' }, shareId: 'sh1', nodes })
const words = (nodes) => Object.fromEntries(nodes.map(({ options }) => [options.id, options.text]))
const text = (id, value) => ({ id, path: 'options.text', value: JSON.stringify(value) })
const noRuns = { aggregate: () => ({ toArray: async () => [] }) }

test('a run\'s record keeps what it replaced as fingerprints: no words, other ones for another slate, note or property', () => {
  const values = createReplacedValues({ masterKey, runs: noRuns })
  const before = [note('a', 'Secret words', { fill: { b: 1, a: 2 } }), note('b', 'Secret words'), note('same', 'Stays'), note('gone', 'Goes')]
  const after = [note('a', 'Agent words', { fill: { a: 2, b: 1 }, xPos: 90 }), note('b', 'Agent words'), note('same', 'Stays'), note('new', 'Came')]
  const { replaced } = values.of('s1', before, after)
  assert.deepEqual(replaced.map((one) => [one.id, one.was.map((was) => was.split(' ')[0])]), [['a', ['options.text', 'options.xPos']], ['b', ['options.text']]])
  assert.doesNotMatch(JSON.stringify(replaced), /Secret|Agent|words/)
  const prints = [...replaced, ...values.of('s2', before, after).replaced].map((one) => one.was[0])
  assert.equal(new Set(prints).size, 4)
  assert.deepEqual(values.of('s1', before, before), {})
  assert.deepEqual(createReplacedValues({ runs: noRuns }).of('s1', before, after), {}, 'a server with no key keeps none')
})

test('whether a heard word has come to the slate: from what the log keeps of a save, for whoever may edit, and no words are in it', async () => {
  for (const key of [masterKey, null]) {
    const rows = []
    const values = createReplacedValues({ masterKey: key, runs: noRuns, savesAfter: async (_id, after) => rows.filter(({ revision }) => revision > after) })
    const saved = (revision, at, words, path = 'options.text') => rows.push({ revision, stored: values.storedOf('s1', at, [['a', path]], [note('a', words), note('b', 'Not of this save')]) })
    const slate = { _id: 's1', revision: 3, nodes: [note('a', 'Cy')] }
    const came = async (said, heard, more = { mayEdit: true }, of = slate) => Boolean((await values.answer(of, [{ ...text('a', said), heard }], true, more)).now?.[0].came)
    saved(2, 1000, 'Ana'); saved(3, 1200, 'Cy')
    assert.doesNotMatch(JSON.stringify(rows), /Ana|Cy|Not of/)
    assert.equal(rows[0].stored.values.length, 1)
    assert.deepEqual([await came('Ana', 900.5), await came('Ana', 1000), await came('Ana', 1001), await came('Dee', 900)], [true, true, false, false])
    // (nobody but an editor is told; nor is anything said of a note this person doesn't get)
    assert.deepEqual([await came('Ana', 900, {}), await came('Ana', 900, { mayEdit: true }, { ...slate, nodes: [note('b', 'B')] })], [false, false])
    // typed on: what is there holds all of it, by a save made with it in its room
    saved(4, 1500, 'Dee went on')
    const on = { ...slate, revision: 4, nodes: [note('a', 'Dee went on')] }
    assert.deepEqual([await came('Dee we', 1400, undefined, on), await came('Dee we', 1600, undefined, on), await came('', 1400, undefined, on)], [true, false, false])
    // a new note names all of itself; a whole slate drawn at once names nothing; one from another slate is another print
    assert.deepEqual(values.storedOf('s1', 1, [['a', '*']], [note('a', 'New')]).values.map((one) => one.split(' ')[1]).includes('options.text'), true)
    assert.equal(values.storedOf('s1', 1, [...Array(200)].map((_, i) => [`n${i}`, '*']), [...Array(200)].map((_, i) => note(`n${i}`, 'x'))), null)
    assert.notDeepEqual(values.storedOf('s2', 1000, [['a', 'options.text']], [note('a', 'Ana')]).values, rows[0].stored.values)
  }
})

const unavailable = mongoUnavailable()
test('what is asked and what is saved, on a real MongoDB', { skip: unavailable }, async (t) => {
  const { db, close } = await openDatabase('slatebox_room_check_')
  t.after(close)
  const slates = db.collection('slates')
  const runs = db.collection('runs')
  const replaced = createReplacedValues({ masterKey, runs })
  const saveCore = createSlateSaveCore({ slates, events: db.collection('events') })
  const deps = { slates, saveCore, replaced, access: db.collection('access'), guestViews: db.collection('guests'), slateAdmin: async () => false,
    rememberInvitedEdit: async () => {}, denied: () => Error('save-denied') }
  const ann = { _id: 'ann', orgId: 'home' }
  let at = 1000
  const stored = async () => (await slates.findOne({ _id: 's1' })).nodes
  // an agent's edit, or a Keep: saved, with its run's record
  const run = async (after) => {
    const before = await stored()
    await slates.updateOne({ _id: 's1' }, { $set: { nodes: after }, $inc: { revision: 1 } })
    await runs.insertOne({ slateId: 's1', slateShareId: 'sh1', createdAt: at += 1, ...replaced.of('s1', before, after) })
  }
  // a page's save: `shows` is what it draws, measured from what it loaded
  const save = (base, shows, more = {}) => saveNativeSlate(deps, ann, { slate: shows, patch: savePatch(base, shows), ...more })
  const fresh = async (...nodes) => { await slates.deleteMany({}); await runs.deleteMany({}); await slates.insertOne({ _id: 's1', userId: 'ann', orgId: 'home', revision: 1, ...doc(...nodes) }) }
  const asked = async (...values) => replaced.storedInstead(await slates.findOne({ _id: 's1' }), values)

  await t.test('the values of before one run or two are out of date, someone\'s newer ones are not', async () => {
    await fresh(note('a', 'Person words'), note('b', 'B'))
    await run([note('a', 'Agent one'), note('b', 'B')])
    await run([note('a', 'Agent two', { xPos: 300 }), note('b', 'B')])
    assert.deepEqual(await asked(text('a', 'Person words'), text('b', 'B, newer'), { id: 'a', path: 'options.xPos', value: '10' }),
      [text('a', 'Agent two'), { id: 'a', path: 'options.xPos', value: '300' }])
    assert.deepEqual(await asked(text('a', 'Agent one')), [text('a', 'Agent two')])
    assert.deepEqual(await asked(text('a', 'Newer still'), text('gone', 'Person words')), [])
  })
  await t.test('words put back on purpose, and saved, are the stored ones', async () => {
    await fresh(note('a', 'Person words'))
    await run([note('a', 'Agent words')])
    await slates.updateOne({ _id: 's1' }, { $set: { nodes: [note('a', 'Person words')] } })
    assert.deepEqual(await asked(text('a', 'Person words')), [])
  })
  await t.test('questions that are none', async () => {
    const slate = await slates.findOne({ _id: 's1' })
    for (const roomSays of [null, 'a', {}, [null], [{ id: { $ne: 1 }, path: 'options.text', value: '"x"' }], [{ id: 'a', path: 'relationships', value: '[]' }], [{ id: 'a', path: 'options.id', value: '"a"' }],
      [{ id: 'a', path: 'options.text', value: 'not text' }], Array(2001).fill(text('a', 'Person words'))]) assert.deepEqual(await replaced.storedInstead(slate, roomSays), [])
  })
  await t.test('a save from before the page knows: the old words are left out and named, everything else is saved', async () => {
    await fresh(note('a', 'Person words'), note('b', 'B'))
    await run([note('a', 'Agent words'), note('b', 'B')])
    const base = saveBaseOf(doc(note('a', 'Agent words'), note('b', 'B')))
    const shows = doc(note('a', 'Person words', { yPos: 70 }), note('b', 'B', { xPos: 55 }))
    const answer = await save(base, shows, { unchecked: { typed: [] } })
    assert.deepEqual(answer.left, [text('a', 'Agent words')])
    assert.deepEqual((await stored()).map(({ options }) => [options.text, options.xPos, options.yPos]), [['Agent words', 10, 70], ['B', 55, 10]])
    // nothing else changed: the slate is not touched
    const { revision } = await slates.findOne({ _id: 's1' })
    await save(base, doc(note('a', 'Person words'), note('b', 'B')), { unchecked: { typed: [] } })
    assert.equal((await slates.findOne({ _id: 's1' })).revision, revision)
  })
  await t.test('what this person typed since is theirs, and so is what the page did not ask about', async () => {
    for (const [unchecked, kept] of [[{ typed: ['a'] }, 'Person words'], [{ only: [['a', 'options.xPos']] }, 'Person words'], [{ only: [['a', 'options.text']] }, 'Agent words'], [undefined, 'Person words'], ['x', 'Agent words']]) {
      await fresh(note('a', 'Person words'))
      await run([note('a', 'Agent words')])
      await save(saveBaseOf(doc(note('a', 'Agent words'))), doc(note('a', 'Person words')), { ...(unchecked && { unchecked }) })
      assert.deepEqual(words(await stored()), { a: kept }, JSON.stringify(unchecked))
    }
  })
  await t.test('a slate with thousands of runs: only those that replaced something on the notes asked about are read', async () => {
    await runs.deleteMany({})
    for (const [name, keys, options] of slateApiIndexes) if (name === 'slateOperationRuns') await runs.createIndex(keys, options)
    const was = ['options.text x']
    const run = (n, more) => ({ _id: `r${n}`, slateId: 's1', slateShareId: 'sh1', createdAt: n, revision: n, plan: { operations: [] }, ...more })
    await runs.insertMany([...Array(4000).keys()].map((n) => run(n, n % 2 ? { replaced: [{ id: `other${n % 50}`, was }] } : {})))
    await runs.insertMany([run(5000, { replaced: [{ id: 'a', was }, { id: 'other1', was }] }), run(5001, { replaced: [{ id: 'b', was }] }), run(5002, { slateShareId: 'another', replaced: [{ id: 'a', was }] })])
    const read = async (ids) => {
      const said = await runs.aggregate(runsThatReplaced('sh1', ids)).explain('executionStats')
      const stats = said.executionStats ?? said.stages[0].$cursor.executionStats
      return { documents: stats.totalDocsExamined, keys: stats.totalKeysExamined, index: /slateShareId_1_replaced\.id_1/.test(JSON.stringify(said)) }
    }
    const few = await read(['a', 'b'])
    assert.equal(few.index, true)
    assert.equal(few.documents, 2)
    assert.ok(few.keys < 10, `${few.keys} keys`)
    assert.equal((await read(['nobody'])).documents, 0)
    assert.deepEqual((await runs.aggregate(runsThatReplaced('sh1', ['a'])).toArray()).map((one) => [one._id, one.replaced.map(({ id }) => id)]), [['r5000', ['a']]])
  })
  await t.test('an edit saved while this save is made: looked at again on the slate as it is then', async () => {
    await fresh(note('a', 'Person words'))
    await run([note('a', 'Agent words')])
    const made = await uncheckedPatch({ replaced, slate: { _id: 's1', shareId: 'sh1' }, patch: savePatch(saveBaseOf(doc(note('a', 'Agent words'))), doc(note('a', 'Person words'))), unchecked: {} })
    assert.deepEqual(made.without([note('a', 'Agent words')]).changed, [])
    assert.deepEqual(made.left(), [text('a', 'Agent words')])
    assert.equal(made.without([note('a', 'Person words')]).changed.length, 1)
    assert.deepEqual(made.left(), [])
  })
})

// The engine's queue of what a room sends (slateboxjs src/core/Collab.ts run and whenApplied).
const queue = () => ({
  applying: null,
  run(task) {
    const work = (this.applying ?? Promise.resolve()).then(task)
    const step = work.then(() => { if (this.applying === step) this.applying = null })
    this.applying = step
  },
  whenApplied() { return this.applying ?? Promise.resolve() },
})
// A canvas with a live room beside it: `shows` is what it draws, `drew` what was drawn on it.
function canvas(loaded) {
  const live = { ...queue(), joined: false, exe({ data }) { slate.shows = withValues(slate.shows, [text(data.id, data.text)]); slate.drew.push(data) } }
  const slate = { shows: structuredClone(loaded), saveBase: saveBaseOf(loaded), drew: [], others: 0, collab: live, nodes: { allNodes: [] },
    othersChange: async (change) => { slate.others += 1; return change() },
    invoker: { onSlateReplaced: async ({ data }) => { slate.shows = JSON.parse(data.snapshot); slate.drew.push('all') } } }
  return slate
}
const until = async (met) => { for (let i = 0; !met() && i < 200; i += 1) await new Promise((done) => { setTimeout(done, 10) }) }
const check = (slate, more = {}) => {
  const asked = []
  const own = more.own ?? new Map()
  const { done, stop } = checkRoom(slate, { exported: () => structuredClone(slate.shows), typed: () => own, again: [5, 5], ...more, ask: async (values) => { asked.push(values); return more.ask ? more.ask(values) : { stored: [] } } })
  return { done, stop, asked, own }
}

test('a page open since before a version was put back, with its room not checked yet: both leave out what is theirs to leave out', async () => {
  const marker = restoredMarker({ options: {} }, 's1', 5000)
  const lines = (...said) => ({ textLines: said })
  const patch = savePatch(saveBaseOf(doc(note('a', 'Loaded'), note('b', 'B'), note('c', 'C'))),
    doc(note('a', 'Room words', { xPos: 50, ...lines('Room', 'words') }), note('b', 'Mate'), note('c', 'Mine')))
  const replaced = { among: async (_slate, values) => values.filter(({ id, path }) => id === 'a' && path === 'options.text') }
  const checked = await uncheckedPatch({ replaced, slate: { _id: 's1', shareId: 'sh1' }, patch, unchecked: { typed: [] } })
  const stored = [note('a', 'Agent words', { xPos: 30, yPos: 70 }), note('b', 'Version'), note('c', 'Version')]
  const heard = { notes: ['b'], paths: [] }
  const taken = patchOnto(marker, null, { patch, heard, fields: 1 }, (one) => checked.without(stored, one))
  assert.deepEqual(taken.changed.map(({ id, paths }) => [id, [...paths].sort()]), [['a', ['options.textLines', 'options.xPos', 'options.yPos']], ['c', ['options.text']]],
    'the agent\'s words stay, a teammate\'s change is not said, and a place goes whole')
  assert.deepEqual(checked.left(), [text('a', 'Agent words')])
  // (no version put back: only what the room had from before the agent)
  assert.deepEqual(patchOnto(null, null, { patch, heard, fields: 1 }, (one) => checked.without(stored, one)).changed.map(({ id, paths }) => [id, [...paths].sort()]),
    [['a', ['options.textLines', 'options.xPos']], ['b', ['options.text']], ['c', ['options.text']]])
})

test('the page: nothing is said before the room is there, and a room that agrees costs no question', async () => {
  const slate = canvas(doc(note('a', 'A')))
  const { done, asked } = check(slate)
  assert.equal(slate.uncheckedRoom(slate.shows), null, 'no room yet: nothing of it is on the page')
  slate.collab.joined = true
  await done
  assert.deepEqual([asked, slate.uncheckedRoom(slate.shows), slate.drew], [[], null, []])
})

test('the page: old words are asked about, the stored ones are drawn as nobody\'s step, and saves say so until then', async () => {
  const slate = canvas(doc(note('a', 'Agent words'), note('b', 'B'), note('mine', 'Was')))
  let answer
  const { done, asked } = check(slate, { own: new Map([['mine', 'Typed'], ['a', null]]), ask: () => new Promise((resolve) => { answer = resolve }) })
  slate.shows = doc(note('a', 'Person words'), note('b', 'B, by a teammate'), note('mine', 'Typed'))
  let drawn
  slate.collab.run(() => new Promise((resolve) => { drawn = resolve }))
  slate.collab.joined = true
  await until(() => drawn)
  assert.deepEqual(slate.uncheckedRoom(slate.shows), { typed: ['mine'] }, 'while the room is being drawn')
  drawn()
  await until(() => answer)
  assert.deepEqual(asked, [[text('a', 'Person words'), text('b', 'B, by a teammate')]])
  assert.deepEqual(slate.uncheckedRoom(slate.shows), { only: [['a', 'options.text'], ['b', 'options.text']] })
  assert.deepEqual(slate.uncheckedRoom(doc(note('a', 'Typed meanwhile'), note('b', 'B'))), null, 'what the page no longer shows is not left out')
  answer({ stored: [text('a', 'Agent words')] })
  await done
  assert.deepEqual(words(slate.shows.nodes), { a: 'Agent words', b: 'B, by a teammate', mine: 'Typed' })
  assert.deepEqual([slate.drew.length, slate.others, slate.uncheckedRoom(slate.shows)], [1, 1, null])
  assert.deepEqual(savePatch(slate.saveBase, slate.shows).changed.map((one) => one.id), ['b', 'mine'])
})

// 2026-12-24: after an Undo the room holds the slate of then, and is not told of an infographic kept later. Opened again, the
// older infographic was drawn under the newer one's page, whose lines lay hidden behind it, and the next save stored that.
test('the page: the back of an infographic stored under everything goes back there once an older room is drawn', async () => {
  const part = (id, slot, section = 'page') => note(id, '', { sbPart: { section, slot } })
  const page = (prefix) => [part(`${prefix}-frame`, 'backdrop'), part(`${prefix}-frame--glow-0`, 'glow'), part(`${prefix}-when--card-0`, 'card', 'when')]
  const words = (prefix) => note(`${prefix}-title--title-0`, prefix, { sbPart: { section: 'title', slot: 'title' } })
  const ids = (nodes) => nodes.map(({ options }) => options.id)
  const [older, newer] = [page('ig-old1'), page('ig-new1')]
  const loaded = doc(...newer, ...older, words('ig-old1'), words('ig-new1'), note('mine', 'M'))
  const orders = []
  const open = (shows) => {
    const slate = canvas(loaded)
    slate.invoker.onNodeToBack = ({ data }) => { orders.push(data.order); slate.shows = { ...slate.shows, nodes: data.order.map((id) => slate.shows.nodes.find((one) => one.options.id === id)) } }
    slate.shows = shows
    slate.collab.joined = true
    return slate
  }
  const slate = open(doc(...older, words('ig-old1'), ...newer, note('mine', 'M'), words('ig-new1'), note('mate', 'By a teammate')))
  await check(slate).done
  assert.deepEqual(ids(slate.shows.nodes), [...ids(newer), ...ids(older), 'ig-old1-title--title-0', 'mine', 'ig-new1-title--title-0', 'mate'], 'only the backs move, the rest stays as the room has it')
  assert.equal(slate.others, 1, 'no step of anyone\'s undo')
  // a page that has them there, and a slate whose first note is someone's own, are left alone
  await check(open(loaded)).done
  const own = canvas(doc(note('mine', 'M'), ...newer))
  own.invoker.onNodeToBack = () => orders.push('own')
  own.shows = doc(...newer, note('mine', 'M'))
  own.collab.joined = true
  await check(own).done
  assert.equal(orders.length, 1)
})

test('the page: a room that answered while the slate was loading is drawn first, then asked about', async () => {
  const slate = canvas(doc(note('a', 'Agent words')))
  const live = slate.collab
  let loaded
  // as the engine does it: the drawing is queued as the wait for the load ends
  live.run(async () => { await new Promise((resolve) => { loaded = resolve }); live.run(async () => { await new Promise((resolve) => { setTimeout(resolve, 20) }); slate.shows = doc(note('a', 'Person words')) }) })
  live.joined = true
  const { done, asked } = check(slate, { ask: async () => ({ stored: [text('a', 'Agent words')] }) })
  await until(() => loaded)
  assert.deepEqual(slate.uncheckedRoom(slate.shows), { typed: [] })
  loaded()
  await done
  assert.deepEqual([asked, words(slate.shows.nodes)], [[[text('a', 'Person words')]], { a: 'Agent words' }])
})

test('work kept offline goes into the room only after the room is drawn, also when it answered while the slate was loading', async () => {
  const live = { ...queue(), isCollabConnected: () => true, synced: true }
  let drawn = false
  live.run(async () => { live.run(async () => { await new Promise((resolve) => { setTimeout(resolve, 20) }); drawn = true }) })
  assert.deepEqual([await roomJoined(live), drawn], [true, true])
  assert.equal(await roomJoined({ ...live, synced: false }), false)
  assert.equal(await roomJoined(null), false)
  const page = readFileSync(new URL('../web/app/imports/api/client/offlineCanvas.js', import.meta.url), 'utf8')
  assert.equal(page.match(/await roomJoined\(liveOf\(slate\)\)/g).length, 2)
})

test('the engine the app uses still names its queue so (roomDrawn)', () => {
  const folder = new URL('../web/app/node_modules/slateboxjs/dist/', import.meta.url)
  const engine = readdirSync(folder).filter((name) => name.endsWith('.mjs')).map((name) => readFileSync(new URL(name, folder), 'utf8')).find((code) => /whenApplied\(\)\s*\{/.test(code))
  assert.match(engine ?? '', /whenApplied\(\)\s*\{\s*return this\.applying\s*\?\?/)
})

test('the page: a place is drawn again too; what changed since the question stays; a note open for writing is waited for', async () => {
  const slate = canvas(doc(note('a', 'Agent words', { xPos: 900 }), note('b', 'Agent on b')))
  slate.shows = doc(note('a', 'Person words'), note('b', 'Old on b'))
  let writing = true
  slate.nodes.allNodes = [{ editor: { isInlineEditing: () => writing } }]
  slate.collab.joined = true
  const stored = [text('a', 'Agent words'), { id: 'a', path: 'options.xPos', value: '900' }, text('b', 'Agent on b')]
  const { done, asked } = check(slate, { ask: async () => ({ stored }) })
  await until(() => asked.length)
  await new Promise((resolve) => { setTimeout(resolve, 150) })
  assert.deepEqual(slate.drew, [])
  assert.ok(slate.uncheckedRoom(slate.shows).only.length, 'and until then its saves say so')
  slate.shows = doc(note('a', 'Person words'), note('b', 'Typed on b'))
  writing = false
  await done
  assert.deepEqual(slate.shows.nodes.map(({ options }) => [options.text, options.xPos]), [['Agent words', 900], ['Typed on b', 10]])
  assert.deepEqual(slate.drew, ['all'])
})

test('the page: an older server, and one that does not answer', async () => {
  const older = canvas(doc(note('a', 'Agent words')))
  older.shows = doc(note('a', 'Person words'))
  older.collab.joined = true
  await check(older, { ask: async () => ({ slateBase: {}, accessLevel: 'EDIT' }) }).done
  assert.deepEqual([older.uncheckedRoom(older.shows), older.drew], [null, []])
  const silent = canvas(doc(note('a', 'Agent words')))
  silent.shows = doc(note('a', 'Person words'))
  silent.collab.joined = true
  const { done, asked } = check(silent, { ask: async () => { throw new Error('no answer') } })
  await done
  assert.equal(asked.length, 3)
  assert.deepEqual(silent.uncheckedRoom(silent.shows), { only: [['a', 'options.text']] }, 'its saves go on saying so')
})

test('what waited on the device from before the page knew is sent saying so, and its words are not taken for typed ones', async () => {
  const slates = offlineSlates({ backend: memoryBackend() })
  const base = doc(note('a', 'Agent words'), note('b', 'B'))
  const shows = doc(note('a', 'Person words'), note('b', 'Typed'))
  const kept = { key: 'sh1', userId: 'ann', slate: shows, saveBase: saveBaseOf(base), access: 'edit', edits: { ...followEdits().state, own: new Map([['b', 'Typed']]) } }
  await slates.keepPending({ ...kept, unchecked: { typed: ['b'] } })
  const [entry] = await slates.waits('sh1', 'ann')
  const page = followEdits()
  page.drew(entry)
  assert.deepEqual([...page.state.own], [['b', 'Typed']])
  const sent = []
  await slates.flush('sh1', 'ann', async (request) => { sent.push(request) })
  assert.deepEqual(sent.map((one) => one.unchecked), [{ typed: ['b'] }])
  await slates.keepPending(kept)
  await slates.flush('sh1', 'ann', async (request) => { sent.push(request) })
  assert.equal('unchecked' in sent[1], false)
})

test('a place, a color or a drawing a note holds under two names is one value, and the stored one is what is shown', async () => {
  const values = createReplacedValues({ masterKey, runs: noRuns })
  // a page's save stores both names, an agent's edit the stored one only
  const person = note('a', 'A', { x: 30, xPos: 30, fontColor: '#111', foregroundColor: '#111', svgContent: '<svg/>', svgString: '<svg/>' })
  const agent = note('a', 'A', { xPos: 700, foregroundColor: '#eee', fontColor: '#eee', svgString: '<svg/>' })
  assert.deepEqual(values.of('s1', [person], [agent]).replaced[0].was.map((was) => was.split(' ')[0]).sort(), ['options.foregroundColor', 'options.xPos'])
  assert.equal(checkedOf({ 'options.x': '5', 'options.xPos': '9' })['options.xPos'], '5', 'the canvas reads its own name first')
  const page = doc(person)
  const base = saveBaseOf(doc(note('a', 'A', { x: 700, xPos: 700, fontColor: '#eee', foregroundColor: '#eee', svgContent: '<svg/>', svgString: '<svg/>' })))
  assert.deepEqual(differing(base, page).map((one) => one.path).sort(), ['options.foregroundColor', 'options.xPos'])
  const stored = [{ id: 'a', path: 'options.xPos', value: '700' }]
  const { options } = withValues(page, stored).nodes[0]
  assert.deepEqual([options.xPos, 'x' in options], [700, false])
  assert.equal(baseWith(saveBaseOf(page), stored).notes.get('a')['options.x'], '700')
  // a save from before the page knows leaves out both names
  const replaced = { among: async (slate, asked) => asked.filter((one) => one.path === 'options.xPos') }
  const made = await uncheckedPatch({ replaced, slate: {}, patch: savePatch(base, page), unchecked: { only: [['a', 'options.xPos']] } })
  assert.deepEqual(made.without([agent]).changed.map((one) => one.paths.sort()), [['options.fontColor', 'options.foregroundColor']])
  assert.deepEqual(made.left(), stored)
})

test('the values of a page that differ from its save base, and a base that takes values over', () => {
  const base = saveBaseOf(doc(note('a', 'A', { link: { url: 'x' } }), note('b', 'B')))
  const page = doc(note('a', 'A2'), note('b', 'B2'), note('new', 'N'))
  page.nodes[0].relationships.associations.push({ id: 'line' })
  assert.deepEqual(differing(base, page, new Map([['b', 'B2']])), [text('a', 'A2')])
  assert.deepEqual(savePatch(baseWith(base, [text('a', 'A2'), { id: 'a', path: 'options.link', value: 'null' }, text('none', 'x')]), page).changed.map((one) => [one.id, one.paths]), [['a', ['relationships']], ['b', ['options.text']]])
})

// The app's own engine on a jsdom page, in a worker as in no-themes.test.mjs: the stand-in canvas above has no glides.
const ENGINE_WORKER = `
const { parentPort, workerData } = require('node:worker_threads')
const { createRequire } = require('node:module')
const { pathToFileURL } = require('node:url')
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
;(async () => {
  const { JSDOM } = createRequire(workerData.webPackage)('jsdom')
  const dom = new JSDOM('<!doctype html><div id="slateCanvas" style="width:800px;height:600px"></div>', { pretendToBeVisual: true })
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle',
    'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent'])
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
  dom.window.SVGElement.prototype.getComputedTextLength = () => 50
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
  console.log = () => {}
  console.warn = () => {}
  try {
    const { Slatebox } = await import(pathToFileURL(workerData.engineModule).href)
    const { drawRoomAtOnce } = await import(workerData.slices)
    const { checkRoom } = await import(workerData.roomCheck)
    const { saveBaseOf } = await import(workerData.patch)
    const slate = await new Slatebox.slate({ container: 'slateCanvas', id: 's1', viewPort: { allowDrag: true } }, {}).init()
    const exported = () => JSON.parse(slate.exportJSON())
    dom.window.matchMedia = () => ({ matches: workerData.still, addEventListener() {}, removeEventListener() {} })
    const at = () => { const { options } = exported().nodes[0]; return [options.xPos, options.yPos, options.rotate?.rotationAngle ?? 0] }
    await slate.loadJSON(workerData.slate)
    if (workerData.undoes) {
      const { ownStepsWait } = await import(workerData.replaceSlate)
      const engine = slate.v2, waits = () => ownStepsWait(engine), said = [waits()]
      engine.nodes.one('a').options.text = 'changed'
      engine.undoRedo.forceSnapshot()
      const { broadcast } = engine
      engine.broadcast = (type, data) => { if (type === 'onSlateReplaced') said.push(data.action, waits()); return broadcast.call(engine, type, data) }
      const did = engine.undoRedo.undo()
      said.push(Boolean(did), waits())
      await engine.undoRedo.whenRestored()
      await wait(0)
      parentPort.postMessage({ said: [...said, waits(), exported().nodes[0].options.text] })
      return
    }
    if (workerData.shares) {
      const engine = slate.v2, ids = () => exported().nodes.map(({ options }) => options.id).sort().join('')
      const whole = (change) => { const next = exported(); change(next.nodes); return () => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(next) } }) }
      const said = []
      engine.undoRedo.forceSnapshot()
      engine.undoRedo.subscribe((state, outcome) => { if (outcome) said.push(outcome.message) })
      const { broadcast } = engine
      let first = null
      engine.broadcast = (type, data) => { if (data?.action === 'undo') first = engine.undoRedo.live[0].nodes.map(({ options }) => options.id).sort().join(''); return broadcast.call(engine, type, data) }
      for (const marked of [false, true]) {
        await engine.ownStep(whole((nodes) => { const like = structuredClone(nodes[0]); Object.assign(like.options, { id: 'd', text: 'hers' }, marked && { changedSince: true }); nodes.push(like) }))
        await engine.whenBuilt?.()
        if (marked) await engine.othersChange(() => { delete engine.nodes.one('d').options.changedSince })
        const did = engine.undoRedo.undo()
        await engine.undoRedo.whenRestored()
        await wait(0)
        said.push([did, first, ids(), 'changedSince' in (engine.nodes.one('d')?.options ?? {})])
      }
      parentPort.postMessage({ said })
      return
    }
    slate.saveBase = saveBaseOf(exported())
    const stored = at()
    const engine = slate.v2
    drawRoomAtOnce(slate)
    let there = false
    Object.defineProperty(engine.collab, 'joined', { get: () => there })
    const asked = []
    const check = () => checkRoom(slate, { exported, typed: () => new Map(), ask: async (values) => {
      asked.push(...values)
      // a teammate moves another note while the question is open
      engine.collab.exe({ type: 'onNodesMove', data: { nodes: [{ id: 'c', x: 300, y: 300 }] } })
      await wait(150)
      return { stored: values.map(({ id, path }) => ({ id, path, value: slate.saveBase.notes.get(id)[path] ?? 'null' })) }
    } }).done
    // opened with no connection: the page waits for its room long before it is there
    let done = workerData.late ? check() : null
    if (done) await wait(700)
    // what the room holds from before the agent's edit, drawn as the room draws it
    const [{ options }] = exported().nodes
    // (two moves of one note, the second before a glide of the first would have ended, and a new size)
    engine.collab.exe({ type: 'onNodesMove', data: { nodeOptions: [{ ...options, x: 500, y: 600, xPos: 500, yPos: 600 }] } })
    engine.collab.exe({ type: 'onNodesMove', data: { dur: 350, nodes: [{ id: 'a', x: 40, y: 50 }] } })
    engine.collab.exe({ type: 'onNodeResized', data: { id: 'a', width: 300, height: 120 } })
    engine.collab.exe({ type: 'onNodeRotated', data: { id: 'a', rotate: { rotationAngle: 30 } } })
    const drawn = at()
    // the person holds another note meanwhile
    const held = engine.nodes.one('b')
    held.isDragging = workerData.hands
    if (workerData.hands) held.position(620, 640)
    // a little of a glide's time, were there one
    if (!done) await wait(60)
    there = true
    done ??= check()
    await wait(150)
    await wait(300)
    const whileHeld = at()
    held.position(700, 710)
    held.isDragging = false
    // and then sizes one
    if (workerData.hands) engine.frameGestureStart('resize')
    await wait(300)
    const whileSized = at()
    engine.frameGestureEnd('resize')
    await done
    const after = at()
    const other = exported().nodes[1].options
    const size = [exported().nodes[0].options.width, exported().nodes[0].options.height]
    await wait(600)
    const later = at()
    const third = exported().nodes[2].options
    // the page has checked its room: a teammate's move glides again
    engine.collab.exe({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 300, y: 300 }] } })
    await wait(150)
    // (on the screen: an export names the place it glides to)
    const { x, y } = engine.nodes.one('a').options
    const onTheWay = [x, y]
    await wait(600)
    parentPort.postMessage({ stored, drawn, asked, whileHeld, whileSized, size, moved: [third.xPos, third.yPos], other: [other.xPos, other.yPos], after, later, onTheWay, arrived: at() })
  } catch (error) { parentPort.postMessage({ failed: String(error?.stack ?? error) }) }
})()
`

const onEngine = async (how) => {
  const webPackage = fileURLToPath(new URL('../web/app/package.json', import.meta.url))
  let folder = dirname(createRequire(webPackage).resolve('slateboxjs'))
  while (!existsSync(join(folder, 'package.json'))) folder = dirname(folder)
  const of = (path) => new URL(`../web/app/imports/api/${path}`, import.meta.url).href
  const worker = new Worker(ENGINE_WORKER, { eval: true, workerData: {
    ...how,
    webPackage,
    engineModule: join(folder, JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).module),
    slices: of('client/slate-load-slices.mjs'),
    roomCheck: of('client/roomCheck.mjs'),
    replaceSlate: of('client/replaceSlate.mjs'),
    patch: of('common/slate-save-patch.mjs'),
    slate: JSON.stringify(doc(note('a', 'A', { xPos: 900, yPos: 800, width: 200, height: 90 }), note('b', 'B', { xPos: 600, yPos: 600, width: 200, height: 90 }), note('c', 'C', { xPos: 1200, yPos: 1200, width: 200, height: 90 }))),
  } })
  const said = await new Promise((resolve, reject) => { worker.once('message', resolve); worker.once('error', reject) })
  await worker.terminate()
  assert.equal(said.failed, undefined)
  return said
}

// A restore waits for its person's own undo (putBack.mjs ownStepsWait) by a name that is private in the engine: another name, and it would wait for nothing.
test('the engine the app uses says that an undo is under way from its press until the room is told', async () => {
  const { said } = await onEngine({ undoes: true })
  assert.deepEqual(said, [false, true, true, 'undo', true, false, 'A'])
})

// A note a restore brings, that a teammate has changed since, is told to the engine so (drawRestored.mjs), and an undo says in the room how
// it knew the notes it takes away by a list that is private in the engine (saveSlateLite.js).
test('the engine the app uses leaves a note of one\'s own step to whoever changed it since, and has the slate from before an undo at hand', async () => {
  const { said } = await onEngine({ shares: true })
  assert.deepEqual(said, [null, [true, 'abcd', 'abc', false], 'Someone else changed that since, so there was nothing of yours to take back there.', [true, 'abcd', 'abcd', false]])
})

for (const { still = false, late = false, hands = true, who = '' } of [{}, { hands: false, who: ', where nobody holds a note' }, { still: true, who: ', for someone who asked for less motion' }, { late: true, who: ', opened with no connection' }]) test(`the engine${who}: a note the room moved and turned is asked about where it stands, not somewhere on its way there`, async () => {
  const said = await onEngine({ still, late, hands })
  const places = said.asked.filter(({ id, path }) => id === 'a' && /Pos$|width|height/.test(path)).map(({ path, value }) => `${path} ${value}`).sort()
  assert.deepEqual(places, ['options.height 120', 'options.width 300', 'options.xPos 40', 'options.yPos 50'])
  assert.equal(JSON.parse(said.asked.find(({ path }) => path === 'options.rotate').value).rotationAngle, 30)
  assert.deepEqual([said.stored, said.drawn], [[900, 800, 0], [40, 50, 30]])
  if (hands) assert.deepEqual([said.whileHeld, said.whileSized, said.other], [[40, 50, 30], [40, 50, 30], [700, 710]], 'the stored place is drawn once the person let go, and what they held stays where they put it')
  assert.deepEqual(said.moved, [300, 300], 'a teammate\'s move made while the question was open')
  assert.deepEqual([said.after, said.size, said.later], [[900, 800, 0], [200, 90], [900, 800, 0]], 'and it stays where the store has it')
  assert.ok(said.onTheWay[0] < 900 && said.onTheWay[0] > 300, `a later move glides: ${said.onTheWay}`)
  assert.deepEqual(said.arrived.slice(0, 2), [300, 300])
})

test('the engine the app uses still names a note held by the pointer so (checkRoom)', () => {
  const folder = new URL('../web/app/node_modules/slateboxjs/dist/', import.meta.url)
  const code = readdirSync(folder).filter((name) => name.endsWith('.mjs')).map((name) => readFileSync(new URL(name, folder), 'utf8')).join('\n')
  assert.match(code, /this\.isDragging\s*=\s*(true|!0)/)
  assert.match(code, /\.slate\._moving\s*=\s*this/)
  assert.match(code, /_frameGestures\s*=\s*new Set/)
  for (const hand of ['resize', 'group-rotate']) assert.match(code, new RegExp(`frameGestureStart\\??\\.?\\(["'\`]${hand}["'\`]\\)`))
})

test('a page that checks its room draws it at once, from before it is let in', () => {
  const create = readFileSync(new URL('../web/app/imports/api/client/createSlate.js', import.meta.url), 'utf8')
  assert.match(create, /if \(!isNew\) drawRoomAtOnce\(slate\)\n\s*letRoomIn\(\)/)
})
