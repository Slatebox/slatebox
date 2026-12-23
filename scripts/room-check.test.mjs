// What a page's live room drew from before an agent's edit: the stored values are shown and stay stored. The server's half
// (server/replaced-values.mjs, methods/native-slate-save.mjs) on a real MongoDB, the page's (client/roomCheck.mjs) on a
// stand-in canvas.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createReplacedValues, runsThatReplaced, uncheckedPatch } from '../web/app/server/replaced-values.mjs'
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
