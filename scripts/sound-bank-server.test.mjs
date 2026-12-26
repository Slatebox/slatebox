// A piece from the bank on a slate, on the server (server/sound/core.mjs, bank-rows.mjs): the one that fits, the next one, who hears a
// made one and who hears ours instead, and that nothing which deletes a slate or an account ever touches the bank.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createSlateSound, PART_BYTES } from '../web/app/server/sound/core.mjs'
import { bankId, rowsOf, wordsOf } from '../web/app/server/sound/bank-rows.mjs'
import { presentationsSetSound, presentationsSoundPart } from '../web/app/server/actions/sound.mjs'
import { sha256 } from './lib/bank-folder.mjs'
import { load, rowsIn } from './sound-bank-load.mjs'
import { PIECES, pieceOf } from '../web/app/imports/api/common/bank-pieces.mjs'

const is = (row, want) => Object.entries(want).every(([key, ask]) => { const v = key.split('.').reduce((from, part) => from?.[part], row); return ask && typeof ask === 'object' ? ('$in' in ask ? ask.$in.includes(v) : '$ne' in ask ? v !== ask.$ne : '$regex' in ask ? new RegExp(ask.$regex).test(v) : false) : v === ask })
function rows() {
  const all = [], change = (row, { $set = {}, $inc = {} }) => { Object.assign(row, structuredClone($set)); for (const [key, by] of Object.entries($inc)) row[key] = (row[key] ?? 0) + by }
  return {
    all, async findOne(want) { return structuredClone(all.find((row) => is(row, want)) ?? null) },
    find: (want, { sort, limit = Infinity } = {}) => ({ toArray: async () => { const got = all.filter((row) => is(row, want)); if (sort) { const [[key, way]] = Object.entries(sort); got.sort((a, b) => way * (a[key] - b[key])) } return structuredClone(got.slice(0, limit)) } }),
    async updateOne(want, how, { upsert = false } = {}) { let row = all.find((one) => is(one, want)); if (!row && upsert) all.push(row = { _id: want._id, ...structuredClone(how.$setOnInsert ?? {}) }); if (row) change(row, how) },
    async findOneAndUpdate(want, how) { const row = all.find((one) => is(one, want)); if (!row) return null; change(row, how); return structuredClone(row) },
    async updateMany(want, how) { for (const row of all.filter((one) => is(one, want))) change(row, how) },
    async deleteMany(want) { for (let i = all.length - 1; i >= 0; i -= 1) if (is(all[i], want)) all.splice(i, 1) },
  }
}
const ANA = { _id: 'ana' }, STUDENT = { _id: 'stu', classroom: { orgId: 'o' } }, GUEST = { _id: 'g', isAnonymous: true }
const slateOf = (id, name, ...texts) => ({ _id: id, userId: 'ana', options: { name }, nodes: texts.map((text, k) => ({ options: { id: `n${k}`, text } })) })
const entryOf = (id, data) => ({ id, bytes: data.length, sha256: 'x', source: { model: 'lyria-4' }, track: { bpm: pieceOf(id).bpm, frames: 9, loud: -14, seconds: 90, parts: [{ kind: 'calm', at: 0, bars: 4, gain: 0 }] } })
const MADE = PIECES.filter(({ by }) => by === 'made').map(({ id }) => id)
function world({ loaded = MADE, factsOf = (_s, user) => ({ user, owner: ANA, classId: null, teamHasClasses: false }) } = {}) {
  const stores = { sounds: rows(), tracks: rows(), parts: rows(), uses: rows() }, time = { now: 1e12 }
  for (const id of loaded) { const { track, parts } = rowsOf(entryOf(id, new Uint8Array(1000).fill(id.length)), new Uint8Array(1000).fill(id.length)); stores.tracks.all.push(track); stores.parts.all.push(...parts) }
  return { ...stores, store: createSlateSound({ ...stores, newId: () => 'never', now: () => new Date((time.now += 1000)), factsOf }) }
}
const code = (promise) => promise.then(() => 'done', (error) => `${error.status} ${error.code}`)
const RIVERS = slateOf('s1', 'The longest rivers', 'Mississippi', 'Missouri')

test('"fits" picks by what the slate says, turns the sound on, and says what the piece was made with', async () => {
  const { store, sounds } = world(), got = await store.set(RIVERS, ANA, { piece: 'fits' })
  assert.deepEqual([got.on, got.music, got.piece, got.effects.set, got.track.id, got.track.bpm], [true, 'bank', 'water', 'water', 'bank-water', 60])
  assert.match(got.by, /Lyria 4/); assert.equal(got.words, 'Still water, with Water transitions.')
  assert.deepEqual([...await store.part(RIVERS, ANA, 'bank-water', 0)].slice(0, 2), [5, 5])
  assert.deepEqual((await store.set(RIVERS, ANA, { piece: 'fits' })).piece, 'water', 'pressed again it is the same one')
  assert.equal(sounds.all[0].setBy, 'pick')
})
test('with our own four alone, "another" is always another piece, and calm is the calm one', async () => {
  for (const about of ['calm', 'warm', 'happy', 'clear', 'wide', null]) {
    const { store } = world({ loaded: [] }), slate = slateOf('own', 'Orders', 'Gateway', 'Queue'), heard = [(await store.set(slate, ANA, about ? { on: true, piece: 'fits', about } : { on: true, music: 'own' })).piece ?? 'first-light']
    if (about === 'calm') assert.equal(heard[0], 'low-tide')
    for (let k = 0; k < 8; k += 1) { const { piece } = await store.set(slate, ANA, { piece: 'another' }); assert.notEqual(piece, heard.at(-1), `${about}: ${heard}`); heard.push(piece) }
    assert.equal(new Set(heard).size, 4, `${about}: all of them come round: ${heard}`)
  }
  const { store } = world({ loaded: [] }), sad = slateOf('sad', 'In memory of the victims', 'They died in the war')
  assert.equal((await store.set(sad, ANA, { piece: 'fits' })).piece, 'low-tide'); assert.equal((await store.set(sad, ANA, { piece: 'another' })).piece, 'low-tide', 'beside a death nothing livelier')
})
test('"another" goes on in the row and round, and leaves the transition sounds', async () => {
  const { store } = world(), heard = []
  await store.set(RIVERS, ANA, { piece: 'fits' })
  for (let k = 0; k < 6; k += 1) { const got = await store.set(RIVERS, ANA, { piece: 'another' }); heard.push(got.piece); assert.equal(got.effects.set, 'water') }
  assert.deepEqual(heard, ['rain', 'piano', 'low-tide', 'first-light', 'water', 'rain'])
})
test('a set somebody chose stays when a piece is picked; one that came with a pick may change', async () => {
  const { store } = world()
  await store.set(RIVERS, ANA, { effects: { set: 'tape', soft: 1, dark: 0, short: 0 } })
  assert.deepEqual((await store.set(RIVERS, ANA, { piece: 'fits' })).effects, { set: 'tape', soft: 1, dark: 0, short: 0 })
  const moon = slateOf('s2', 'How far is the moon'); await store.set(moon, ANA, { effects: { set: 'glass' } })
  assert.equal((await store.set(moon, ANA, { piece: 'fits' })).piece, 'piano', 'the night sky does not go with glass')
  const both = await store.set(slateOf('s3', 'Rivers'), ANA, { piece: 'fits', effects: { set: 'wood' } }); assert.equal(both.effects.set, 'wood')
})
test('the next slate of the same person plays something else', async () => {
  const { store } = world(), got = []
  for (const id of ['a', 'b', 'c']) got.push(await store.set(slateOf(id, 'Rivers and lakes'), ANA, { piece: 'fits' }))
  assert.deepEqual(got.map(({ piece }) => piece), ['water', 'rain', 'piano']); assert.equal(new Set(got.map(({ effects }) => effects.set)).size, 3)
})
test('a student, a guest, a class and somebody signed out hear ours in its place, are never told, and never get a part of it', async () => {
  const school = (_s, user) => ({ user, owner: ANA, classId: 'c1', teamHasClasses: false })
  for (const [user, facts] of [[STUDENT], [GUEST], [null], [ANA, school]]) {
    const { store, sounds } = world(facts ? { factsOf: facts } : {})
    sounds.all.push({ _id: 's1', on: true, music: 'bank', piece: 'water', level: 0, effects: { set: 'glass' } })
    const got = await store.read(RIVERS, user)
    assert.deepEqual([got.music, got.piece, got.track, got.by, got.words], ['own', 'low-tide', null, undefined, 'Low tide, with Glass transitions.'])
    assert.equal(await code(store.part(RIVERS, user, 'bank-water', 0)), '404 not_found')
    if (user) { assert.equal(pieceOf((await store.set(RIVERS, user, { piece: 'fits' })).piece).by, 'ours'); assert.equal(await code(store.set(RIVERS, user, { piece: 'rain' })), '403 music_school') }
  }
})
test('a server without the bank plays ours and says nothing is missing; asked for by name it says so', async () => {
  const { store, sounds } = world({ loaded: [] }), got = await store.set(RIVERS, ANA, { piece: 'fits' })
  assert.deepEqual([got.music, got.piece, got.effects.set, got.track], ['own', 'low-tide', 'water', null])
  assert.equal(await code(store.set(RIVERS, ANA, { piece: 'water' })), '409 no_piece'); assert.equal(await code(store.set(RIVERS, ANA, { piece: 'unheard-of' })), '400 no_piece')
  sounds.all[0].music = 'bank'; sounds.all[0].piece = 'sunrise'
  assert.deepEqual(await store.read(RIVERS, ANA).then(({ music, piece, by }) => [music, piece, by]), ['own', 'morning-walk', undefined])
  const some = world({ loaded: ['rain'] }); assert.equal((await some.store.set(RIVERS, ANA, { piece: 'fits' })).piece, 'rain', 'of the row only what is there')
})
test('ours by name, back to the first of ours, no music, and the bank again', async () => {
  const { store } = world(), say = async (what) => { const { music, piece, on } = await store.set(RIVERS, ANA, what); return [on, music, piece] }
  assert.deepEqual(await say({ piece: 'paper-lanterns' }), [true, 'own', 'paper-lanterns'])
  assert.deepEqual(await say({ music: 'own' }), [true, 'own', undefined]); assert.deepEqual(await say({ piece: 'cosmic' }), [true, 'bank', 'cosmic'])
  assert.deepEqual(await say({ music: 'none' }), [true, 'none', 'cosmic']); assert.deepEqual(await say({ music: 'bank' }), [true, 'bank', 'cosmic'])
  assert.deepEqual(await say({ on: false, piece: 'cosmic' }), [false, 'bank', 'cosmic']); assert.deepEqual(await say({ level: 1 }), [false, 'bank', 'cosmic'])
})
test('the bank outlives every slate and every account', async () => {
  const { store, tracks, parts, sounds } = world(), before = [tracks.all.length, parts.all.length]
  await store.set(RIVERS, ANA, { piece: 'fits' }); await store.removeSlates(['s1']); assert.equal(sounds.all.length, 0)
  await store.set(slateOf('s9', 'Rivers'), ANA, { piece: 'fits' }); await store.removeAccount('ana')
  assert.deepEqual([tracks.all.length, parts.all.length], before); assert.equal(sounds.all[0].updatedBy, null)
})
test('only a piece that is on the slate is handed out, and a row of somebody\'s own can not pass for one of the bank', async () => {
  const { store, tracks, parts } = world({ loaded: ['rain'] })
  await store.set(RIVERS, ANA, { piece: 'fits' })
  assert.equal(await code(store.part(RIVERS, ANA, 'bank-water', 0)), '404 not_found'); assert.equal(await code(store.part(RIVERS, ANA, 'bank-rain', 7)), '404 not_found')
  // a piece that is in the bank, and on another slate, is not on this one
  const all = world(); await all.store.set(RIVERS, ANA, { piece: 'water' }); await all.store.set(slateOf('s2', 'Snow'), ANA, { piece: 'rain' })
  assert.ok((await all.store.part(RIVERS, ANA, 'bank-water', 0)).length); for (const id of ['bank-rain', 'bank-piano']) assert.equal(await code(all.store.part(RIVERS, ANA, id, 0)), '404 not_found', id)
  tracks.all[0].bank = false; parts.all[0].bank = false
  assert.equal((await store.read(RIVERS, ANA)).track, null); assert.equal(await code(store.part(RIVERS, ANA, 'bank-rain', 0)), '404 not_found')
})
test('the rows of a piece: cut to size, of no slate and no account, and nothing that does not belong', () => {
  const data = new Uint8Array(PART_BYTES * 2 + 5), { track, parts } = rowsOf(entryOf('winter', data), data)
  assert.deepEqual(parts.map((one) => [one._id, one.data.length]), [['bank-winter:0', PART_BYTES], ['bank-winter:1', PART_BYTES], ['bank-winter:2', 5]])
  assert.deepEqual([track._id, track.pieces, track.slateId, track.userId, track.bank, bankId('winter')], ['bank-winter', 3, null, null, true, 'bank-winter'])
  assert.throws(() => rowsOf({ ...entryOf('winter', data), id: 'low-tide' }, data), /no made piece/); assert.throws(() => rowsOf({ ...entryOf('winter', data), id: 'warm' }, data), /no made piece/)
  assert.throws(() => rowsOf(entryOf('winter', data), data.subarray(1)), /bytes/); assert.throws(() => rowsOf({ ...entryOf('winter', data), track: { bpm: 61, parts: [] } }, data), /beats/)
})
test('a pick reads only what may be seen: comments and what a board still hides are left out', () => {
  assert.deepEqual(wordsOf({ options: { name: 'Quiz' }, nodes: [{ options: { text: 'Rivers' } }, { isComment: true, options: { text: 'war' } }, { options: { isComment: true, text: 'war' } }, null, { options: {} }] }), { title: 'Quiz', texts: ['Rivers'] })
  assert.deepEqual(wordsOf(undefined), { title: '', texts: [] })
})
test('the action takes a piece by name, fits and another; what is no name goes no further, and the server says which there are', async () => {
  // a server learns pieces with its bank, so the action's own list can not name them all any more: the store does (400 no_piece)
  const { piece, music } = presentationsSetSound.input.properties, name = new RegExp(piece.pattern)
  for (const id of ['fits', 'another', 'wide-open', ...PIECES.map(({ id }) => id)]) assert.match(id, name); for (const id of ['', 'Water', '../x', 'bank:water', 'x'.repeat(25)]) assert.doesNotMatch(id, name)
  assert.ok(music.enum.includes('bank')); await assert.rejects(world({ loaded: ['water'] }).store.set(RIVERS, ANA, { piece: 'no-such' }), /There are: .*low-tide.*water\./)
  assert.doesNotThrow(() => presentationsSetSound.precheck({}, { shareId: 'x', piece: 'fits' })); assert.throws(() => presentationsSetSound.precheck({}, { shareId: 'x' }))
  assert.match(bankId('water'), new RegExp(presentationsSoundPart.input.properties.id.pattern))
})

test('a piece the app does not know is taken with its own description, and without one it is not', () => {
  const data = new Uint8Array(9), entry = { id: 'lesson', name: 'First lesson', about: 'A small upright piano', group: 'warm', subjects: ['books', 'nonsense'], instead: 'water', key: 'C major', bytes: 9, sha256: 'x', track: { bpm: 84, frames: 9, loud: -14, seconds: 90, parts: [{ kind: 'calm', at: 0, bars: 4, gain: 0 }] } }
  const { track } = rowsOf(entry, data); assert.equal(track.name, 'First lesson'); assert.deepEqual([track.piece.group, track.piece.subjects, track.piece.instead, track.piece.bpm], ['warm', ['books'], 'first-light', 84], 'what stands in for it is one of ours')
  assert.equal(rowsOf({ ...entry, group: 'loud' }, data).track.piece.group, 'warm', 'every piece is in one of the groups')
  for (const wrong of [{ name: '' }, { about: undefined }, { id: 'a/b' }]) assert.throws(() => rowsOf({ ...entry, ...wrong }, data), /no made piece/, JSON.stringify(wrong))
})
test('the loader works by a path that goes through a link, as a folder in /tmp can be: it never ends without a word', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'bank-link-')); t.after(() => rmSync(folder, { recursive: true, force: true })); symlinkSync(import.meta.dirname, join(folder, 'scripts'))
  const { MONGO_URL: _, ...env } = process.env, { status, stderr } = spawnSync(process.execPath, [join(folder, 'scripts/sound-bank-load.mjs')], { env, encoding: 'utf8' })
  assert.equal(status, 1); assert.match(stderr, /Usage/)
})
test('an operator loads the folder: looks first, writes only when told, twice is once, and only the bank is ever touched', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'bank-')); t.after(() => rmSync(folder, { recursive: true, force: true }))
  const put = (id, fill, size) => { const data = Buffer.alloc(size, fill); writeFileSync(join(folder, `${id}.pack`), data); return { ...entryOf(id, data), file: `${id}.pack`, sha256: sha256(data) } }
  const list = (...pieces) => writeFileSync(join(folder, 'bank.json'), JSON.stringify({ pieces }))
  const water = put('water', 1, PART_BYTES + 5), focus = put('focus', 2, 9); list(water, focus)
  const mongo = () => { const kept = rows(); return Object.assign(kept, { insertOne: async (row) => { assert.ok(!kept.all.some(({ _id }) => _id === row._id), 'one row a name'); kept.all.push(row) }, countDocuments: async (want) => kept.all.filter((row) => is(row, want)).length }) }
  const tracks = mongo(), parts = mongo(), mine = { _id: 'm', slateId: 's1' }; tracks.all.push(mine); parts.all.push({ _id: 'm:0', trackId: 'm', slateId: 's1' })
  assert.deepEqual((await load({ tracks, parts }, rowsIn(folder))).added, ['bank-water', 'bank-focus']); assert.equal(tracks.all.length, 1, 'without --write nothing is written')
  await load({ tracks, parts }, rowsIn(folder), { write: true }); assert.deepEqual([tracks.all.length, parts.all.length], [3, 4])
  assert.deepEqual((await load({ tracks, parts }, rowsIn(folder), { write: true })).same, ['bank-water', 'bank-focus'])
  parts.all.splice(parts.all.findIndex(({ _id }) => _id === 'bank-water:1'), 1); list(water, put('focus', 3, 11))
  assert.deepEqual((await load({ tracks, parts }, rowsIn(folder), { write: true })).changed, ['bank-water', 'bank-focus']); assert.deepEqual([tracks.all.length, parts.all.length], [3, 4])
  // one piece left out, or taken away again: only its own rows go
  const without = mongo(), sound = mongo(); assert.deepEqual((await load({ tracks: without, parts: sound }, rowsIn(folder), { write: true, out: ['water'] })).added, ['bank-focus'])
  assert.deepEqual((await load({ tracks, parts }, [], { out: ['focus', 'never-there'] })).removed, ['bank-focus']); assert.equal(tracks.all.length, 3, 'said, not done')
  await load({ tracks, parts }, rowsIn(folder), { write: true, out: ['focus'] }); assert.deepEqual([tracks.all.map(({ _id }) => _id), parts.all.map(({ _id }) => _id)], [['m', 'bank-water'], ['m:0', 'bank-water:0', 'bank-water:1']])
  await load({ tracks, parts }, [], { write: true, remove: true }); assert.deepEqual([tracks.all.map(({ _id }) => _id), parts.all.map(({ _id }) => _id)], [['m'], ['m:0']])
  writeFileSync(join(folder, 'water.pack'), 'another file'); assert.throws(() => rowsIn(folder), /not the file/)
  list(water, focus, { ...focus, id: 'rain', file: 'rain.pack' }); assert.throws(() => rowsIn(folder), /rain\.pack/)
})
