// The music there is to choose from (server/sound/core.mjs, choices, sample and reuse; server/actions/sound.mjs): what fits a slate,
// pieces a server learned with its bank, and "Made before": music somebody had made for one slate, used on another. Whoever could not
// hear it on the slate it was made for, or may not have made music on this one, is given nothing, by any door.
import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { madePiece } from './lib/made-piece.mjs'
import { createSlateSound, MUSIC_COST_MICROS } from '../web/app/server/sound/core.mjs'
import { bankId, rowsOf } from '../web/app/server/sound/bank-rows.mjs'
import { sampleOf } from '../web/app/server/sound/sample.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'
import { unpackSound } from '../web/app/imports/api/common/sound-pack.mjs'
import { presentationsSetSound } from '../web/app/server/actions/sound.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'

const at = (row, path) => path.split('.').reduce((from, key) => from?.[key], row)
const fits = (row, want) => Object.entries(want).every(([key, ask]) => {
  if (key === '$or') return ask.some((one) => fits(row, one))
  const is = at(row, key)
  if (ask && typeof ask === 'object' && !(ask instanceof Date)) return Object.entries(ask).every(([op, v]) => ({ $in: () => v.includes(is), $ne: () => is !== v, $lt: () => is !== undefined && is < v, $gt: () => is !== undefined && is > v, $exists: () => (is !== undefined) === v, $regex: () => new RegExp(v).test(is) })[op]())
  return ask === null ? is === undefined || is === null : is === ask
})
function rows() {
  const all = [], change = (row, how, fresh) => { Object.assign(row, structuredClone(how.$set ?? {}), fresh ? structuredClone(how.$setOnInsert ?? {}) : {}); for (const [key, by] of Object.entries(how.$inc ?? {})) row[key] = (row[key] ?? 0) + by; for (const key of Object.keys(how.$unset ?? {})) delete row[key] }
  return {
    all,
    async findOne(want) { return structuredClone(all.find((row) => fits(row, want)) ?? null) },
    find: (want, { sort, limit = Infinity } = {}) => ({ toArray: async () => { const got = all.filter((row) => fits(row, want)); if (sort) { const [[key, way]] = Object.entries(sort); got.sort((a, b) => way * (a[key] - b[key])) } return structuredClone(got.slice(0, limit)) } }),
    async insertOne(row) { assert.ok(!all.some(({ _id }) => _id === row._id), `twice: ${row._id}`); all.push(row) },
    async updateOne(want, how, { upsert = false } = {}) { let row = all.find((one) => fits(one, want)); if (!row && upsert) { row = { _id: want._id }; all.push(row); change(row, how, true) } else if (row) change(row, how, false) },
    async updateMany(want, how) { for (const row of all.filter((one) => fits(one, want))) change(row, how, false) },
    async findOneAndUpdate(want, how) { const row = all.find((one) => fits(one, want)); if (!row) return null; change(row, how, false); return structuredClone(row) },
    async deleteMany(want) { for (let i = all.length - 1; i >= 0; i -= 1) if (fits(all[i], want)) all.splice(i, 1) },
  }
}
const PIECE = madePiece()
const ANSWER = { ok: true, status: 200, headers: new Map(), json: async () => ({ candidates: [{ content: { parts: [{ text: 'is_instrumental: true\nbpm: 80' }, { inlineData: { mimeType: 'audio/wav', data: PIECE.wav.toString('base64') } }] } }] }) }
const PEOPLE = {
  ana: { _id: 'ana' }, ben: { _id: 'ben' }, gus: { _id: 'gus', isAnonymous: true }, stu: { _id: 'stu', classroom: { orgId: 'o2' } }, tea: { _id: 'tea', education: { status: 'verified' } },
}
const LINK = 'projectlinkkey1234567890'
const slateOf = (_id, name, more = {}) => ({ _id, shareId: `share-${_id}`, userId: 'ana', options: { name, isPrivate: true }, nodes: [], ...more })
const NEW = { id: 'lesson', name: 'First lesson', about: 'A small upright piano and a friendly beat', group: 'warm', subjects: ['books', 'teaching'], key: 'C major', instead: 'morning-walk' }
const made = madeTrack(PIECE.wav, PIECE.order)
const entryOf = (say) => ({ ...say, bytes: made.data.length, sha256: 'x', source: { model: 'lyria-4' }, track: made.track })

/**
 * Slates a, b and c of Ana's; who else may open or change one is said by `rights` ('ben:a': 'EDIT'), `links` the same by a project's link;
 * `classes`: slates of a class. Everything through the registry, as the page and an agent come to it.
 */
function world({ rights = {}, links = {}, classes = [], published = [], bank = [NEW], owners = {} } = {}) {
  const stores = { sounds: rows(), tracks: rows(), parts: rows(), uses: rows() }, time = { now: Date.parse('2026-12-24T12:00:00Z') }, sent = [], charged = [], opened = []
  const slates = Object.fromEntries([['a', 'Q3 numbers'], ['b', 'The longest rivers'], ['c', 'Launch day']].map(([id, name]) => [id, slateOf(id, name, owners[id] ? { userId: owners[id] } : {})]))
  for (const one of bank) { const { track, parts } = rowsOf(entryOf(one), made.data); stores.tracks.all.push(track); stores.parts.all.push(...parts) }
  let n = 0
  const store = createSlateSound({
    ...stores, newId: () => `t${(n += 1)}`, now: () => new Date((time.now += 1000)), provider: () => ({ name: 'google', model: 'lyria-4', key: 'k' }), meter: async (order, call) => { const got = await call(); charged.push(order.costMicros); return got },
    factsOf: (slate, user) => ({ user, owner: PEOPLE[slate.userId] ?? null, classId: classes.includes(slate._id) ? 'c1' : null, teamHasClasses: false }), fetch: async (url) => { sent.push(url); return ANSWER }, log: { warn() {} },
  })
  const who = (id) => PEOPLE[id] ?? null, roleOf = (id, userId) => (slates[id] ? (slates[id].userId === userId ? 'EDIT' : rights[`${userId}:${id}`] ?? null) : null)
  const deps = {
    slateSound: Object.fromEntries(['read', 'set', 'make', 'part', 'choices', 'sample', 'reuse'].map((name) => [name, (slate, id, ...more) => store[name](slate, who(id), ...more)])),
    shareIdOfSlate: async (id) => slates[id]?.shareId ?? null,
    resolveSlateForUser: async (shareId, userId, { projectKey = null } = {}) => { const id = shareId.slice(6), by = roleOf(id, userId) ?? (projectKey === LINK ? links[`${userId}:${id}`] ?? null : null); opened.push([shareId, userId, projectKey]); return by ? { slate: slates[id], canRead: true, canEdit: by === 'EDIT' } : null },
    publishedTalkSlate: async (shareId) => (published.includes(shareId.slice(6)) ? slates[shareId.slice(6)] : null),
    authorizeTokenForSlate: async (token, shareId, write) => { const id = shareId.slice(6), by = roleOf(id, token.userId ?? token.ownerId); return { slate: slates[id] ?? null, authorized: Boolean(by && (!write || by === 'EDIT')), access: { canEdit: by === 'EDIT' } } },
  }
  const registry = createAppRegistry({ deps, sound: true, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => time.now }) }), methods = ddpMethodsFor(registry, registry.list(), { makeError: (error, words) => Object.assign(new Error(words), { code: error }), loadUser: async (id) => who(id), scopes: ['slates:read', 'slates:write'] })
  const call = (userId, id, slate, input = {}, options = undefined) => methods[`presentations.${id}`].call({ userId, connection: {}, unblock() {} }, { shareId: `share-${slate}`, ...input }, options)
  const before = async (userId, slate, options) => (await call(userId, 'getSound', slate, { bank: true }, options)).bank?.before
  return { ...stores, store, slates, call, before, sent, charged, rights, classes, opened, registry }
}
const code = (promise) => promise.then(() => 'done', (error) => error.code ?? error.message)
const KEYED = { projectKey: LINK }
/** Ana has a piece made for slate a. */
const started = async (how) => { const all = world(how), got = await all.call('ana', 'setSound', 'a', { describe: 'warm' }); return { ...all, id: got.track.id } }

test('the list: what fits first, every piece with its line, its tempo and its group, and only for people who may change the sound', async () => {
  const { call } = world({ rights: { 'ben:b': 'VIEW' } }), { bank } = await call('ana', 'getSound', 'b', { bank: true })
  assert.equal(bank.fits.length, 4); assert.equal(bank.fits[0], 'low-tide', 'rivers'); assert.ok(bank.fits.every((id) => bank.pieces.some((one) => one.id === id)))
  assert.deepEqual(bank.pieces.find(({ id }) => id === 'lesson'), { id: 'lesson', name: 'First lesson', about: NEW.about, tempo: 'Easy', group: 'warm', by: 'Made with Google Lyria 4', part: 'bank-lesson' })
  assert.equal(bank.pieces.find(({ id }) => id === 'low-tide').by, undefined); assert.deepEqual(bank.before, [])
  const grief = world(); grief.slates.b.options.name = 'The funeral of a friend'; assert.ok((await grief.call('ana', 'getSound', 'b', { bank: true })).bank.fits.every((id) => ['low-tide', 'piano'].includes(id)), 'nothing cheerful is put there to fill the row')
  assert.equal((await call('ben', 'getSound', 'b', { bank: true })).bank, undefined, 'somebody who only looks'); assert.equal((await call('ana', 'getSound', 'b')).bank, undefined, 'and only when it is asked for')
})
test('a piece the app never heard of plays under its own name; taken out of the bank, its stand-in plays and nothing breaks', async () => {
  const { call, tracks, parts } = world(), got = await call('ana', 'setSound', 'b', { piece: 'lesson' })
  assert.deepEqual([got.on, got.music, got.piece, got.name, got.about, got.track.id], [true, 'bank', 'lesson', 'First lesson', NEW.about, 'bank-lesson']); assert.match(got.words, /^First lesson, with /)
  const school = world({ classes: ['b'] }); school.sounds.all.push({ _id: 'b', on: true, music: 'bank', piece: 'lesson', level: 0, effects: { set: 'glass' } })
  assert.deepEqual(await school.call('ana', 'getSound', 'b').then(({ music, piece, name, track }) => [music, piece, name, track]), ['own', 'morning-walk', 'Morning walk', null], 'the one that stands in for it by its own description')
  await tracks.deleteMany({ bank: true }); await parts.deleteMany({ bank: true })
  assert.deepEqual(await call('ana', 'getSound', 'b').then(({ on, music, piece, track }) => [on, music, piece, track]), [true, 'own', 'first-light', null])
  assert.equal(await code(call('ana', 'setSound', 'b', { piece: 'lesson' })), 'no_piece')
})
test('about: a few words the piece should suit, and "another" goes on in the same', async () => {
  const { call, sounds } = world({ bank: [NEW, { ...NEW, id: 'candle', name: 'One candle', group: 'quiet', subjects: ['grief'] }, { ...NEW, id: 'stones', name: 'Stone garden', group: 'quiet', subjects: [] }] })
  assert.equal((await call('ana', 'setSound', 'a', { about: 'our course' })).piece, 'lesson')
  const calm = await call('ana', 'setSound', 'a', { piece: 'fits', about: 'calm' }), next = await call('ana', 'setSound', 'a', { piece: 'another' })
  assert.deepEqual([calm.piece, next.piece].sort(), ['candle', 'stones'], 'both of them quiet'); assert.deepEqual(sounds.all[0].aim, { subject: null, group: 'quiet' })
  await call('ana', 'setSound', 'a', { piece: 'fits' }); assert.equal(sounds.all[0].aim, null)
  for (const wrong of [{ piece: 'lesson', about: 'calm' }, { reuse: 'last', piece: 'fits' }, { reuse: 'last', describe: 'warm' }, { reuse: 'last', about: 'calm' }]) assert.throws(() => presentationsSetSound.precheck({}, { shareId: 'x', ...wrong }), JSON.stringify(wrong))
})
test('a set of transition sounds nobody chose goes with the piece that is taken; a chosen one stays', async () => {
  const { call } = world({ bank: [{ ...NEW, sets: ['tape', 'air'] }] })
  assert.equal((await call('ana', 'setSound', 'a', { piece: 'lesson' })).effects.set, 'tape')
  await call('ana', 'setSound', 'b', { effects: { set: 'glass' } }); assert.equal((await call('ana', 'setSound', 'b', { piece: 'lesson' })).effects.set, 'glass')
})
test('a few seconds to choose by: calm and then full, about nine seconds, for people who may put it on this slate', async () => {
  const cut = sampleOf(made), { left, rate } = unpackSound(cut, cut.length), seconds = left.length / rate, loud = (from, to) => Math.sqrt(left.subarray(Math.round(from * rate), Math.round(to * rate)).reduce((sum, v) => sum + v * v, 0) / ((to - from) * rate))
  assert.ok(seconds > 7 && seconds < 11, String(seconds)); assert.ok(loud(seconds - 3, seconds - 1) > loud(0.5, 3) * 1.1, 'fuller in 3D'); assert.ok(cut.length < 700 * 1024)
  const { call } = world({ rights: { 'ben:b': 'VIEW', 'stu:b': 'EDIT', 'gus:b': 'EDIT' }, classes: ['c'] }), ask = (userId, slate, id = 'bank-lesson') => call(userId, 'soundPart', slate, { id, index: 0, try: true })
  const got = await ask('ana', 'b'); assert.equal(got.data, Buffer.from(cut).toString('base64')); assert.equal(got.loud, made.track.loud)
  assert.equal(await code(call('ana', 'soundPart', 'b', { id: 'bank-lesson', index: 0 })), 'not_found', 'the whole piece only once it is on the slate')
  for (const [userId, slate] of [['ben', 'b'], ['stu', 'b'], ['gus', 'b'], ['ana', 'c'], ['ben', 'a']]) assert.equal(await code(ask(userId, slate)), userId === 'gus' ? await code(ask('gus', slate)) : 'not_found', `${userId} on ${slate}`)
  assert.notEqual(await code(ask('gus', 'b')), 'done'); assert.equal(await code(ask('ana', 'b', 'bank-nothing')), 'not_found')
})

test('made before: used on another slate at once, free, and not asked of the maker of music again', async () => {
  const { call, before, sent, charged, uses, tracks, parts, id } = await started(), asked = [sent.length, charged.length], [one] = await before('ana', 'b')
  assert.deepEqual([one.id, one.name, one.tempo], [id, 'Warm', 'Easy']); assert.deepEqual(await before('ana', 'a'), [], 'the one that is on this slate is not offered to it')
  assert.ok((await call('ana', 'soundPart', 'b', { id, index: 0, try: true })).data, 'and can be heard before')
  const used = JSON.stringify(uses.all), got = await call('ana', 'setSound', 'b', { reuse: id })
  assert.deepEqual([got.on, got.music, got.made.name], [true, 'made', 'Warm']); assert.notEqual(got.track.id, id, 'a copy of its own')
  assert.deepEqual([sent.length, charged.length], asked); assert.equal(JSON.stringify(uses.all), used, 'none of the day\'s')
  for (let index = 0; index < got.track.pieces; index += 1) assert.equal((await call('ana', 'soundPart', 'b', { id: got.track.id, index })).data, (await call('ana', 'soundPart', 'a', { id, index })).data)
  assert.equal((await call('ana', 'getSound', 'a')).track.id, id, 'the first slate keeps its own')
  const again = await call('ana', 'setSound', 'b', { reuse: id }); assert.equal(again.track.id, got.track.id, 'twice is once'); assert.equal(tracks.all.filter(({ slateId }) => slateId === 'b').length, 1)
  assert.deepEqual((await before('ana', 'c')).length, 1, 'one piece on two slates is one in the list'); assert.equal(MUSIC_COST_MICROS > 0, true); assert.ok(parts.all.every(({ trackId }) => tracks.all.some(({ _id }) => _id === trackId)))
})
test('the first slate deleted: the other one plays on; the account deleted: nothing is left', async () => {
  const { store, call, tracks, parts, id } = await started(), got = await call('ana', 'setSound', 'b', { reuse: id })
  await store.removeSlates(['a']); assert.equal((await call('ana', 'getSound', 'b')).track.id, got.track.id); assert.ok((await call('ana', 'soundPart', 'b', { id: got.track.id, index: 0 })).data)
  assert.equal((await call('ana', 'setSound', 'c', { reuse: got.track.id })).music, 'made', 'and goes on from there')
  await store.removeAccount('ana'); assert.deepEqual([tracks.all.filter(({ bank }) => !bank).length, parts.all.filter(({ bank }) => !bank).length], [0, 0]); assert.equal((await call('ana', 'getSound', 'b')).music, 'own')
})
test('a copy that is replaced goes, and nobody\'s only one ever does', async () => {
  const { call, before, tracks, id } = await started()
  const two = (await call('ana', 'setSound', 'b', { describe: 'cozy' })).track.id
  await call('ana', 'setSound', 'c', { reuse: id }); await call('ana', 'setSound', 'c', { reuse: two })
  assert.equal(tracks.all.filter(({ slateId }) => slateId === 'c').length, 1); assert.deepEqual((await before('ana', 'c')).map((one) => one.id), [id])
  await call('ana', 'setSound', 'b', { reuse: id }); assert.ok(tracks.all.some(({ _id }) => _id === two), 'made for b, and still there'); assert.deepEqual((await before('ana', 'b')).map(({ name }) => name), ['Cozy'])
})

test('describing another piece takes nothing away: the one before it is offered, on this slate too, and only to its maker', async () => {
  const { call, before, tracks, parts, sent, id } = await started({ rights: { 'ben:a': 'EDIT', 'ben:c': 'EDIT' } }), names = async (userId, slate) => (await before(userId, slate)).map(({ name }) => name)
  await call('ana', 'setSound', 'b', { describe: 'cozy' }); await call('ana', 'setSound', 'a', { describe: 'bright' })
  assert.deepEqual(await names('ana', 'c'), ['Bright', 'Cozy', 'Warm'], 'three were paid for'); assert.deepEqual(await names('ana', 'a'), ['Cozy', 'Warm'])
  assert.equal(await code(call('ana', 'soundPart', 'a', { id, index: 0 })), 'not_found', 'it is not what this slate plays')
  const asked = sent.length, got = await call('ana', 'setSound', 'a', { reuse: id }); assert.deepEqual([got.made.name, got.track.id, sent.length], ['Warm', id, asked], 'back again, and no copy of it'); assert.deepEqual(await names('ana', 'a'), ['Bright', 'Cozy'])
  // a colleague has one made for the same slate: hers stays hers, and he is given none of it
  await call('ben', 'setSound', 'a', { describe: 'cozy' }); assert.deepEqual(await names('ben', 'c'), ['Cozy']); assert.ok((await names('ana', 'b')).includes('Warm'))
  assert.equal(await code(call('ben', 'setSound', 'c', { reuse: id })), 'not_found'); assert.equal(await code(call('ben', 'soundPart', 'a', { id, index: 0, try: true })), 'not_found'); assert.equal(await code(call('ben', 'soundPart', 'a', { id, index: 0 })), 'not_found')
  assert.ok(parts.all.every(({ trackId }) => tracks.all.some(({ _id }) => _id === trackId)))
})
test('a copy goes when another piece is described, but never when its maker could not get it anywhere else', async () => {
  const one = await started(), copies = (all) => all.tracks.all.filter(({ slateId, from }) => slateId === 'b' && from).length
  await one.call('ana', 'setSound', 'b', { reuse: one.id }); await one.call('ana', 'setSound', 'b', { describe: 'cozy' }); assert.equal(copies(one), 0); assert.ok((await one.before('ana', 'c')).some(({ name }) => name === 'Warm'))
  for (const [name, turn] of [['its slate is somebody else\'s now', (all) => { all.slates.a.userId = 'ben' }], ['its slate is gone', (all) => all.store.removeSlates(['a'])]]) for (const next of [{ describe: 'cozy' }, 'reuse']) {
    const all = await started(); await all.call('ana', 'setSound', 'b', { reuse: all.id }); const other = next === 'reuse' ? (await all.call('ana', 'setSound', 'c', { describe: 'cozy' })).track.id : null
    await turn(all); await all.call('ana', 'setSound', 'b', other ? { reuse: other } : next); assert.equal(copies(all), other ? 2 : 1, name); assert.ok((await all.before('ana', 'c')).some((had) => had.name === 'Warm'), name)
  }
})
// every door: [who asks, on which slate, what differs, by a project's link]
const DOORS = {
  'somebody else, by the id': ['ben', 'b', { rights: { 'ben:b': 'EDIT', 'ben:a': 'EDIT' } }],
  'somebody else, on the very slate it was made for': ['ben', 'a', { rights: { 'ben:a': 'EDIT' } }],
  'a student in the team': ['stu', 'b', { rights: { 'stu:b': 'EDIT', 'stu:a': 'EDIT' } }],
  'a teacher\'s school account': ['tea', 'b', { rights: { 'tea:b': 'EDIT', 'tea:a': 'EDIT' } }],
  'its maker, on a slate of a class': ['ana', 'b', { classes: ['b'] }],
  'its maker, on a slate a student owns': ['ana', 'b', { owners: { b: 'stu' }, rights: { 'ana:b': 'EDIT' } }],
  'its maker, where they only look': ['ana', 'b', { owners: { b: 'ben' }, rights: { 'ana:b': 'VIEW' } }],
  'its maker, on a slate they can not open': ['ana', 'b', { owners: { b: 'ben' } }],
  'its maker, by a project\'s link that lets them edit': ['ana', 'b', { owners: { b: 'ben' }, links: { 'ana:b': 'EDIT' } }, KEYED],
  'its maker, on a published talk of somebody else': ['ana', 'b', { owners: { b: 'ben' }, published: ['b'] }],
}
test('no other door gives it: not on the list, not to hear, not to use, and nothing is written', async () => {
  for (const [name, [userId, slate, how, options]] of Object.entries(DOORS)) {
    const { call, before, tracks, parts, sounds, id } = await started(how), was = JSON.stringify([tracks.all.length, parts.all.length, sounds.all.map(({ _id, made: one }) => [_id, one?.id])])
    assert.ok(!(await before(userId, slate, options).catch(() => []))?.length, `${name}: the list`)
    assert.match(await code(call(userId, 'soundPart', slate, { id, index: 0, try: true }, options)), /not_found|forbidden/, `${name}: to hear`)
    for (const reuse of [id, 'last']) assert.match(await code(call(userId, 'setSound', slate, { reuse }, options)), /not_found|forbidden|own_right_required|music_school|music_sign_in|no_music/, `${name}: ${reuse}`)
    assert.equal(JSON.stringify([tracks.all.length, parts.all.length, sounds.all.map(({ _id, made: one }) => [_id, one?.id])]), was, name)
  }
})
test('its maker, when the slate it was made for is not theirs to open any more, or has become a classroom\'s', async () => {
  for (const [name, turn] of [['taken off it', (all) => { all.slates.a.userId = 'ben' }], ['a class since', (all) => { all.classes.push('a') }], ['given to a student', (all) => { all.slates.a.userId = 'stu'; all.rights['ana:a'] = 'EDIT' }], ['gone', (all) => { delete all.slates.a }]]) {
    const all = await started({ classes: [] }); assert.equal((await all.before('ana', 'b')).length, 1); turn(all)
    assert.deepEqual(await all.before('ana', 'b'), [], name); for (const reuse of [all.id, 'last']) assert.match(await code(all.call('ana', 'setSound', 'b', { reuse })), /not_found|no_music/, name)
    assert.equal(await code(all.call('ana', 'soundPart', 'b', { id: all.id, index: 0, try: true })), 'not_found', name)
  }
})
test('the link this page was opened by opens no other slate', async () => {
  // Ana had a piece made for slate a; since then a is Ben's, and a project's link she holds would open it
  const all = await started({ links: { 'ana:a': 'EDIT', 'ana:b': 'EDIT' } }); all.slates.a.userId = 'ben'
  assert.deepEqual(await all.before('ana', 'b', KEYED), []); assert.equal(await code(all.call('ana', 'setSound', 'b', { reuse: all.id }, KEYED)), 'not_found')
  assert.ok(all.opened.filter(([shareId]) => shareId === 'share-a').slice(1).every(([, , key]) => key === null), 'the other slate is never asked for with the link')
})
test('"the music from my last presentation": the last one of theirs with music, whatever kind it is', async () => {
  const { call, sounds } = await started()
  assert.equal((await call('ana', 'setSound', 'c', { reuse: 'last' })).made.name, 'Warm')
  await call('ana', 'setSound', 'a', { piece: 'lesson' }); assert.deepEqual(await call('ana', 'setSound', 'b', { reuse: 'last' }).then(({ music, piece }) => [music, piece]), ['bank', 'lesson'])
  // taken out of the bank since: what the old talk plays now is used, and nobody is shown a list of names
  const out = world(); await out.call('ana', 'setSound', 'a', { piece: 'lesson' }); await out.tracks.deleteMany({ bank: true }); await out.parts.deleteMany({ bank: true })
  const old = await out.call('ana', 'getSound', 'a'), now = await out.call('ana', 'setSound', 'b', { reuse: 'last' }); assert.deepEqual([now.on, now.music, now.piece], [true, old.music, old.piece ?? 'first-light']); assert.equal(old.music, 'own')
  await call('ana', 'setSound', 'a', { music: 'none' }); await call('ana', 'setSound', 'c', { on: false })
  assert.equal(await code(world().call('ana', 'setSound', 'b', { reuse: 'last' })), 'no_music'); assert.ok(sounds.all.every(({ updatedBy }) => updatedBy === 'ana'))
  // it plays there, and somebody else had it made
  const other = world({ rights: { 'ben:a': 'EDIT', 'ben:b': 'EDIT' } }); await other.call('ana', 'setSound', 'a', { describe: 'warm' }); await other.call('ben', 'setSound', 'a', { level: -1 })
  assert.equal(await code(other.call('ben', 'setSound', 'b', { reuse: 'last' })), 'no_music')
})
test('an agent does the same with its owner\'s rights: lists, takes, and uses again', async () => {
  const { registry, id } = await started(), agent = { kind: 'agent', userId: 'ana', scopes: ['slates:read', 'slates:write'], token: { userId: 'ana', ownerId: 'ana' } }, run = (name, input) => registry.run(agent, `presentations.${name}`, { shareId: 'share-b', ...input })
  const { bank } = (await run('getSound', { bank: true })).body
  assert.deepEqual(bank.before.map((one) => one.id), [id]); assert.ok(bank.pieces.length > 4)
  const got = (await run('setSound', { reuse: id })).body; assert.equal(got.music, 'made'); assert.equal(got.track, null, 'no sound data')
  await assert.rejects(run('soundPart', { id, index: 0, try: true }))
})
