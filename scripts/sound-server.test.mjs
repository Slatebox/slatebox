// The music somebody describes, on the server: who may have it made, that a student, a class, a guest or anybody unknown never
// reaches the maker, that a failure loses and charges nothing, the limits, and what is kept and deleted (server/sound).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { madePiece } from './lib/made-piece.mjs'
import { createSlateSound, KEPT, MUSIC_COST_MICROS, nameOf, PART_BYTES } from '../web/app/server/sound/core.mjs'
import { createFacts } from '../web/app/server/sound/facts.mjs'
import { MUSIC_KEY, MUSIC_REFUSALS, musicProvider, schoolish } from '../web/app/server/sound/gate.mjs'
import { musicRequest, MUSIC_HOST } from '../web/app/server/sound/provider.mjs'
import soundActions, { presentationsGetSound, presentationsSetSound, presentationsSoundPart } from '../web/app/server/actions/sound.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { soundOn } from '../web/app/imports/api/common/talk-sound-flag.mjs'

// a store of rows with what core.mjs asks of one
const at = (row, path) => path.split('.').reduce((from, key) => from?.[key], row)
const fits = (row, want) => Object.entries(want).every(([key, ask]) => {
  if (key === '$or') return ask.some((one) => fits(row, one))
  const is = at(row, key)
  if (ask && typeof ask === 'object' && !(ask instanceof Date)) return Object.entries(ask).every(([op, v]) => ({ $in: () => (Array.isArray(is) ? is.some((each) => v.includes(each)) : v.includes(is)), $ne: () => is !== v, $lt: () => is !== undefined && is < v, $gt: () => is !== undefined && is > v, $exists: () => (is !== undefined) === v, $regex: () => new RegExp(v).test(is) })[op]())
  return ask === null ? is === undefined || is === null : is === ask
})
function rows() {
  const all = [], change = (row, how, fresh) => { Object.assign(row, structuredClone(how.$set ?? {}), fresh ? structuredClone(how.$setOnInsert ?? {}) : {}); for (const [key, by] of Object.entries(how.$inc ?? {})) row[key] = (row[key] ?? 0) + by; for (const key of Object.keys(how.$unset ?? {})) delete row[key] }
  return {
    all,
    async findOne(want) { return structuredClone(all.find((row) => fits(row, want)) ?? null) },
    find: (want) => ({ toArray: async () => structuredClone(all.filter((row) => fits(row, want))) }),
    async insertOne(row) { assert.ok(!all.some(({ _id }) => _id === row._id)); all.push(row) },
    async updateOne(want, how, { upsert = false } = {}) { let row = all.find((one) => fits(one, want)); if (!row && upsert) { row = { _id: want._id }; all.push(row); change(row, how, true) } else if (row) change(row, how, false) },
    async updateMany(want, how) { for (const row of all.filter((one) => fits(one, want))) change(row, how, false) },
    async findOneAndUpdate(want, how) { const row = all.find((one) => fits(one, want)); if (!row) return null; change(row, how, false); return structuredClone(row) },
    async deleteMany(want) { for (let i = all.length - 1; i >= 0; i -= 1) if (fits(all[i], want)) all.splice(i, 1) },
  }
}
const PIECE = madePiece({ bpm: 60, sections: [{ kind: 'calm', bars: 8 }, { kind: 'lift', bars: 8 }, { kind: 'full', bars: 8 }, { kind: 'end', bars: 6 }] })
const SPOKEN = madePiece({ bpm: 60, sections: PIECE.order.sections, voice: true })
const answer = (wav, { instrumental = true, status = 200, body = null } = {}) => ({ ok: status < 400, status, headers: new Map(), json: async () => body ?? { candidates: [{ content: { parts: [{ text: `is_instrumental: ${instrumental}\nbpm: 60` }, { inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }] } }] } })
const KEY = 'secret-key-value', SLATE = { _id: 's1', userId: 'ana' }, ANA = { _id: 'ana', orgId: 'o1', teams: [{ orgId: 'o1', role: 'owner' }] }, BEN = { _id: 'ben' }
const ADULT = (_slate, user) => ({ user, owner: ANA, classId: null, teamHasClasses: false })

function world({ factsOf = ADULT, provider = () => ({ name: 'google', model: 'lyria-4', key: KEY }), say = () => answer(PIECE.wav), meter = null, limits } = {}) {
  const sent = [], logs = [], stores = { sounds: rows(), tracks: rows(), parts: rows(), uses: rows() }, time = { now: new Date('2026-12-23T12:00:00Z') }
  let n = 0
  const store = createSlateSound({ ...stores, newId: () => `t${(n += 1)}`, now: () => time.now, provider, factsOf, meter, fetch: async (url, options) => { sent.push({ url, options }); return say(sent.length) }, log: { warn: (words) => logs.push(words) }, ...(limits ? { limits } : {}) })
  return { store, sent, logs, time, ...stores }
}
const code = (promise) => promise.then(() => 'made', (error) => error.code ?? error.error ?? error.message)

test('off until an operator turns it on, with a key of its own name; the general Google key is never taken', () => {
  const on = { music: { on: true } }
  assert.equal(musicProvider({}, on), null)
  assert.equal(musicProvider({ [MUSIC_KEY]: KEY }, {}), null)
  assert.equal(musicProvider({ [MUSIC_KEY]: KEY }, { music: { on: 'true' } }), null)
  for (const name of ['GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY']) assert.equal(musicProvider({ [name]: KEY }, on), null, name)
  assert.deepEqual(musicProvider({ [MUSIC_KEY]: KEY }, on), { name: 'google', model: 'lyria-4', key: KEY })
  assert.equal(musicProvider({ [MUSIC_KEY]: KEY }, { music: { on: true, model: '../../x?key=' } }).model, 'lyria-4')
})
test('every server has sound in presentations, Cloud and your own, until an operator turns it off', () => {
  assert.equal(soundOn({}, {}), true); assert.equal(soundOn(undefined, undefined), true); assert.equal(soundOn({}, { presentationSound: { on: true } }), true)
  assert.equal(soundOn({}, { presentationSound: { on: false } }), false)
  for (const off of ['0', 'false', 'OFF']) assert.equal(soundOn({ SLATEBOX_PRESENTATION_SOUND: off }, { presentationSound: { on: true } }), false, off)
  assert.equal(soundOn({ SLATEBOX_PRESENTATION_SOUND: '1' }, { presentationSound: { on: false } }), true)
})
test('a student never reaches the maker, whichever way they come; nor a class, a teacher\'s school account, a guest or anybody unknown', async () => {
  const student = { _id: 'stu', classroom: { orgId: 'o2' } }
  const cases = {
    'a student on a slate of an adult': [student, ADULT],
    'a student by team role': [{ _id: 'stu', teams: [{ orgId: 'o2', role: 'student' }] }, ADULT],
    'a co-teacher': [{ _id: 'co', teams: [{ orgId: 'o2', role: 'coteacher' }] }, ADULT],
    'a verified teacher': [{ _id: 'tea', education: { status: 'verified' } }, ADULT],
    'a teacher being checked': [{ _id: 'tea', education: { status: 'review' } }, ADULT],
    'a teacher whose yearly check lapsed': [{ _id: 'tea', education: { status: 'lapsed' } }, ADULT],
    'a teacher who was turned down': [{ _id: 'tea', education: { status: 'denied' } }, ADULT],
    'a teacher whose access was taken back': [{ _id: 'tea', education: { status: 'revoked' } }, ADULT],
    'an adult on a slate a student owns': [ANA, (_s, user) => ({ user, owner: student, classId: null, teamHasClasses: false })],
    'an adult on a slate in a class': [ANA, (_s, user) => ({ user, owner: ANA, classId: 'c1', teamHasClasses: false })],
    'an adult in a team that has classes': [ANA, (_s, user) => ({ user, owner: ANA, classId: null, teamHasClasses: true })],
    'facts that can not be read': [ANA, () => { throw new Error('database') }],
    'nothing known': [ANA, () => null],
    'an owner that is gone': [ANA, () => ({ unknown: true })],
    'a guest': [{ _id: 'g', isAnonymous: true }, ADULT],
    'nobody': [null, ADULT],
  }
  for (const [name, [user, factsOf]] of Object.entries(cases)) {
    const { store, sent, parts, sounds } = world({ factsOf })
    for (const asked of [{ wish: 'warm' }, { vibe: 'warm' }]) assert.match(await code(store.make(SLATE, user, asked)), /^music_(school|sign_in)$/, name)
    assert.equal(sent.length, 0, `${name}: nothing was sent`)
    assert.equal(parts.all.length + sounds.all.length, 0, name)
    const seen = await store.read(SLATE, user)
    assert.equal(seen.canDescribe, false); assert.match(seen.why, /Slatebox's own music plays\.$/, name)
  }
  assert.equal(schoolish(undefined), true)
})
/** The rows the facts are read from, as the server has them. */
function classes({ organizations = [], rosterClasses = [], ltiPlatforms = [], ltiClasses = [], accounts = [ANA, BEN] } = {}) {
  const stores = Object.fromEntries(Object.entries({ organizations, rosterClasses, ltiPlatforms, ltiClasses }).map(([name, all]) => { const store = rows(); store.all.push(...all); return [name, store] }))
  return createFacts({ accountOf: async (id) => accounts.find(({ _id }) => _id === id) ?? null, classOfProject: async (id) => (id === 'class-project' ? 'c1' : null), collections: () => stores })
}
test('a team with classes is found however they came: a roster, an LMS over LTI, or from before', async () => {
  const cases = {
    'a class of a roster': { rosterClasses: [{ _id: 'r', orgId: 'o1' }] },
    'a team a roster made for a teacher': { organizations: [{ _id: 'o1', classroom: { teacherId: 'ana' } }] },
    'a team an LMS is connected to': { organizations: [{ _id: 'o1', classroom: { classes: true } }] },
    'an LMS connected before teams were marked': { ltiPlatforms: [{ _id: 'p', orgId: 'o1' }] },
    'whoever teaches a class of an LMS, in no team of it': { ltiClasses: [{ _id: 'l', orgId: 'far-away', teacherIds: ['ana'] }] },
  }
  for (const [name, found] of Object.entries(cases)) for (const user of [ANA, BEN]) {
    const { store, sent } = world({ factsOf: classes(found) })
    assert.equal(await code(store.make(SLATE, user, { wish: 'warm' })), 'music_school', `${name}, ${user._id}`)
    assert.equal(sent.length, 0); assert.equal((await store.read(SLATE, user)).canDescribe, false)
  }
  const { store, sent } = world({ factsOf: classes({ organizations: [{ _id: 'o1' }], rosterClasses: [{ _id: 'r', orgId: 'o9' }], ltiClasses: [{ _id: 'l', orgId: 'o9', teacherIds: ['zoe'] }] }) })
  assert.equal(await code(store.make(SLATE, ANA, { wish: 'warm' })), 'made', 'a team without any'); assert.equal(sent.length, 1)
})
test('a teacher\'s class team counts when it is not the team they are in now, for them and for a colleague who presents their slate', async () => {
  const teacher = { _id: 'tea', orgId: 'o1', teams: [{ orgId: 'o1', role: 'owner' }, { orgId: 'school', role: 'owner' }] }, slate = { _id: 's1', userId: 'tea', orgId: 'o1' }
  const { store, sent } = world({ factsOf: classes({ organizations: [{ _id: 'o1' }, { _id: 'school', classroom: { teacherId: 'tea' } }], accounts: [teacher, BEN] }) })
  for (const user of [teacher, BEN]) assert.equal(await code(store.make(slate, user, { wish: 'warm' })), 'music_school', user._id)
  assert.equal(await code(store.make({ _id: 's2', userId: 'ben', projectId: 'class-project' }, BEN, { wish: 'warm' })), 'music_school', 'a class project')
  assert.equal(await code(store.make({ _id: 's3', userId: 'nobody' }, BEN, { wish: 'warm' })), 'music_school', 'an owner that is gone')
  assert.equal(sent.length, 0)
})
test('the music can be turned down and up: it costs nothing, and the slate keeps it', async () => {
  const { store, sent, sounds } = world(), set = await store.set(SLATE, ANA, { level: -2 })
  assert.equal(set.level, -2); assert.equal(sounds.all[0].level, -2); assert.equal(sent.length, 0)
  assert.equal((await store.set(SLATE, ANA, { on: true })).level, -2); assert.equal((await store.set(SLATE, ANA, { level: -9 })).level, -3)
  assert.equal((await store.make(SLATE, ANA, { wish: 'warm' })).level, -3, 'a new piece is as loud as the old one was')
})
test('two people change it in the same moment: both changes are kept', async () => {
  const w = world(); await w.store.set(SLATE, ANA, { on: true, music: 'own' })
  for (const [set, level] of [['paper', -2], ['wood', 1], ['water', 0], ['tape', 2]]) {
    await Promise.all([w.store.set(SLATE, ANA, { effects: { set } }), w.store.set(SLATE, BEN, { level }), w.store.set(SLATE, ANA, { piece: 'low-tide' })])
    const now = await w.store.read(SLATE, ANA); assert.deepEqual([now.effects.set, now.level, now.piece], [set, level, 'low-tide'])
  }
  const fresh = world(); await Promise.all([fresh.store.set(SLATE, ANA, { on: true, effects: { set: 'glass' } }), fresh.store.set(SLATE, BEN, { level: -1 })])
  const now = await fresh.store.read(SLATE, ANA); assert.deepEqual([now.on, now.effects.set, now.level], [true, 'glass', -1], 'also as the first ones')
})
test('turned off while a piece is being made: the piece is there, and the slate stays silent', async () => {
  let done = null
  const { store } = world({ say: () => new Promise((give) => { done = () => give(answer(PIECE.wav)) }) })
  await store.set(SLATE, ANA, { on: true })
  const making = store.make(SLATE, ANA, { wish: 'warm' })
  while (!done) await new Promise((next) => { setImmediate(next) })
  assert.equal((await store.set(SLATE, ANA, { on: false })).on, false)
  done()
  const made = await making
  assert.deepEqual([made.on, made.music], [false, 'made'])
})
test('a slate whose sound was off, and only got quieter meanwhile, has its new piece turned on', async () => {
  let done = null
  const { store } = world({ say: () => new Promise((give) => { done = () => give(answer(PIECE.wav)) }) }), making = store.make(SLATE, ANA, { wish: 'warm' })
  while (!done) await new Promise((next) => { setImmediate(next) })
  await store.set(SLATE, ANA, { level: -1 }); done()
  assert.equal((await making).on, true)
})
test('while a piece is made, that person\'s other calls go on; quick ones keep their order', async () => {
  const registry = createAppRegistry({ deps: {}, sound: true }), said = []
  const methods = ddpMethodsFor({ run: async (_who, id) => { said.push(id); return { body: {} } } }, registry.list(), { makeError: (code_, words) => new Error(words), loadUser: async () => ({ _id: 'ana' }), scopes: [] })
  const call = async (id) => { const order = []; await methods[id].call({ userId: 'ana', connection: {}, unblock: () => order.push(said.length) }, {}); return order }
  assert.deepEqual(await call('presentations.setSound'), [0], 'before anything else is done'); assert.deepEqual(await call('presentations.getSound'), [])
})
test('a piece an adult had made: a student, a class or a guest who opens it hears our own, and can fetch none of it', async () => {
  const hide = { now: ADULT }, { store } = world({ factsOf: (...args) => hide.now(...args) })
  const made = await store.make(SLATE, ANA, { wish: 'warm' })
  assert.equal(made.music, 'made'); assert.equal(made.track.pieces, Math.ceil((2 * Math.ceil(made.track.frames / 2)) / PART_BYTES))
  assert.ok((await store.part(SLATE, BEN, made.track.id, 0)).length > 1000, 'a colleague hears it')
  for (const user of [{ _id: 'stu', classroom: { orgId: 'o2' } }, { _id: 'g', isAnonymous: true }, null]) {
    const seen = await store.read(SLATE, user)
    assert.deepEqual([seen.on, seen.music, seen.made, seen.track], [true, 'own', null, null])
    assert.equal(await code(store.part(SLATE, user, made.track.id, 0)), 'not_found')
  }
  hide.now = (_s, user) => ({ user, owner: ANA, classId: 'moved-into-a-class', teamHasClasses: false })
  assert.equal((await store.read(SLATE, ANA)).music, 'own')
  assert.equal(await code(store.part(SLATE, ANA, made.track.id, 0)), 'not_found')
})
test('one request, to one address, with the key in its header only and the direction in its words', async () => {
  const { store, sent, logs, tracks, sounds, parts } = world()
  const said = await store.make(SLATE, ANA, { wish: 'warm, for ana@example.com, with a singer' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, `${MUSIC_HOST}/v1beta/models/lyria-4:generateContent`)
  assert.equal(sent[0].options.headers['x-goog-api-key'], KEY)
  const words = JSON.parse(sent[0].options.body).contents[0].parts[0].text
  assert.match(words, /Purely instrumental/); assert.doesNotMatch(words, /ana@|singer|o1|s1/)
  assert.ok(!sent[0].options.body.includes(KEY) && !sent[0].url.includes(KEY))
  for (const kept of [said, tracks.all, sounds.all, parts.all.map(({ data, ...row }) => row), logs]) assert.ok(!JSON.stringify(kept).includes(KEY))
  assert.equal(said.making, false, 'it is there: the page may ask for another'); assert.match(said.say, /left out|Voices stay out/); assert.equal(said.on, true); assert.match(said.words, /^Warm/)
  assert.equal(musicRequest({ model: 'm', key: KEY, order: 'x' }).options.redirect, 'error', 'the key does not follow anybody elsewhere')
})
test('making it fails: the slate keeps its sound, nothing is counted, nothing is charged, and it is said plainly', async () => {
  const charged = [], meter = async (order, call) => { const got = await call(); charged.push(order); return got }
  const fails = {
    music_voice: [() => answer(SPOKEN.wav), () => answer(PIECE.wav, { instrumental: false })],
    music_busy: [() => answer(PIECE.wav, { status: 429 })],
    music_failed: [() => answer(PIECE.wav, { status: 500, body: { error: KEY } }), () => ({ ok: true, status: 200, headers: new Map(), json: async () => { throw new Error('no') } })],
    music_declined: [() => answer(PIECE.wav, { body: { promptFeedback: { blockReason: 'OTHER' } } })],
    music_unreachable: [() => { throw new Error(`fetch failed ${KEY}`) }],
    music_sound: [() => answer(Buffer.from('nothing'))],
  }
  for (const [want, ways] of Object.entries(fails)) for (const way of ways) {
    let next = () => answer(PIECE.wav)
    const { store, uses, tracks, parts, logs, sounds } = world({ say: () => next(), meter })
    const first = await store.make(SLATE, ANA, { vibe: 'warm' }); charged.length = 0
    const before = JSON.stringify([parts.all.length, tracks.all.length, sounds.all[0].made])
    next = way
    await assert.rejects(store.make(SLATE, ANA, { wish: 'quiet' }), (error) => { assert.equal(error.code, want); assert.ok(error.message.includes(KEPT)); assert.ok(!error.message.includes(KEY)); return true })
    assert.deepEqual(charged, [], want)
    assert.equal(JSON.stringify([parts.all.length, tracks.all.length, sounds.all[0].made]), before, want)
    assert.equal((await store.read(SLATE, ANA)).track.id, first.track.id); assert.equal(sounds.all[0].making, undefined)
    assert.equal(uses.all.find(({ _id }) => _id.startsWith('ana:')).made, 1, 'only the one that was made counts')
    assert.ok(!logs.join().includes(KEY))
  }
})
/** A meter that charges when the piece is there, as ours does. */
const till = (refuse = null) => { const charged = []; return { charged, meter: async (order, call) => { const got = await call(); if (refuse) throw refuse; charged.push(order.costMicros); return got } } }
/** The slate as people hear it, with the rows that hold it. */
const heard = async ({ store, tracks, parts, sounds }) => { const { on, music, level, made, track, making } = await store.read(SLATE, ANA); return { on, music, level, made, track: track?.id, making, tracks: tracks.all.length, parts: parts.all.length, kept: sounds.all[0].made } }
/** Where the database can fail once a piece is made. A test for each: every one makes four whole pieces. */
const BREAKS = {
  'its rows': (all) => { all.tracks.insertOne = async () => { throw new Error('database') } },
  'putting it on the slate': (all) => { const real = all.sounds.updateOne; all.sounds.updateOne = async (want, how, more) => { if (how.$set?.made?.id === 't2') throw new Error('database'); return real(want, how, more) } },
  'putting it on the slate, though it got there': (all) => { const real = all.sounds.updateOne; all.sounds.updateOne = async (want, how, more) => { await real(want, how, more); if (how.$set?.made?.id === 't2') throw new Error('database') } },
  'reading it back': (all) => { const real = all.tracks.findOne; all.tracks.findOne = async (want) => { if (want._id === 't2') throw new Error('database'); return real(want) } },
  'the slate is gone meanwhile': (all) => { const real = all.sounds.updateOne; all.sounds.updateOne = async (want, how, more) => (how.$set?.made?.id === 't2' ? undefined : real(want, how, more)) },
}
for (const [name, way] of Object.entries(BREAKS)) test(`the database fails once the piece is made (${name}): nothing is charged, and the slate has what it had`, async () => {
  const paid = [], said = []
  for (const on of [true, false]) {
    const { charged, meter } = till(), all = world({ meter })
    await all.store.make(SLATE, ANA, { vibe: 'warm' }); await all.store.set(SLATE, ANA, { on, level: -1 }); charged.length = 0
    const before = await heard(all), real = { ...all.sounds }, rows_ = { ...all.tracks }
    way(all)
    said.push([name, await all.store.make(SLATE, ANA, { wish: 'quiet' }).then(() => 'made', (error) => (/^music_/.test(error.code) && error.message.endsWith(KEPT) ? 'said' : error.message))])
    Object.assign(all.sounds, real); Object.assign(all.tracks, rows_)
    if (charged.length) paid.push(name)
    else assert.deepEqual(await heard(all), before, name)
    assert.equal(all.uses.all.find(({ _id }) => _id.startsWith('ana:')).made, 1, name)
  }
  assert.deepEqual(paid, [], 'charged for a piece that is not there')
  assert.deepEqual(said, [[name, 'said'], [name, 'said']])
})
test('the charge is refused at the end: the piece goes, and the slate has what it had', async () => {
  const bill = till(), all = world({ meter: (...args) => bill.meter(...args) })
  await all.store.make(SLATE, ANA, { vibe: 'warm' }); const before = await heard(all)
  bill.meter = till(Object.assign(new Error('no balance'), { error: 'pro-images' })).meter
  assert.equal(await code(all.store.make(SLATE, ANA, { wish: 'quiet' })), 'pro-images')
  assert.deepEqual(await heard(all), before)
})
test('once it is charged nothing takes the piece away: whatever fails then, it is on the slate and the person is told so', async () => {
  const { charged, meter } = till(), all = world({ meter: async (...args) => { const got = await meter(...args); for (const store of [all.sounds, all.tracks, all.parts, all.uses]) for (const does of ['findOne', 'updateOne', 'deleteMany', 'findOneAndUpdate']) { const real = store[does]; store[does] = async (...more) => { if (all.down) throw new Error('database'); return real(...more) } } all.down = true; return got } })
  const made = await all.store.make(SLATE, ANA, { wish: 'quiet' })
  all.down = false
  assert.deepEqual(charged, [MUSIC_COST_MICROS]); assert.equal(made.music, 'made'); assert.equal(made.making, false)
  assert.equal((await heard(all)).track, made.track.id)
})
test('our meter: a charge that breaks half way keeps the piece, a refusal gives it back', async () => {
  const { createMusicMeter } = await import('../web/app/server/sound/meter.mjs'), { runAIAction, chargeFixed, installMeter } = await import('../web/app/server/metering/context.mjs')
  const down = () => { throw new Error('database') }, no = () => { throw Object.assign(new Error('no balance'), { error: 'pro-images' }) }
  try {
    for (const [name, { begin = () => {}, record = () => {}, finish = () => {} }, want] of [['all well', {}, 'made'], ['the ledger fails', { record: down }, 'made'], ['closing it fails', { finish: down }, 'made'], ['refused at the end', { record: no }, 'pro-images'], ['refused before', { begin: no }, 'pro-images']]) {
      const seen = []
      installMeter({ enabled: () => true, begin: async (opts) => { begin(); return { ...opts, route: 'balance' } }, record: async (_action, entry) => { seen.push(entry.costMicros); record(); return { costMicros: entry.costMicros } }, finish: async () => finish() })
      const all = world({ meter: createMusicMeter({ runAIAction, chargeFixed, log: { warn() {} } }) })
      assert.equal(await code(all.store.make(SLATE, ANA, { wish: 'quiet' })), want, name)
      assert.equal(all.tracks.all.length, want === 'made' ? 1 : 0, name); assert.equal((await all.store.read(SLATE, ANA)).music, want === 'made' ? 'made' : 'own', name)
      if (name === 'refused before') { assert.equal(all.sent.length, 0); assert.deepEqual(seen, []) } else assert.deepEqual(seen, [MUSIC_COST_MICROS], name)
    }
  } finally { installMeter(null) }
})
test('music that did not come back costs nothing but is one of the day\'s tries, and it says just that', async () => {
  const { charged, meter } = till(), { store, sent } = world({ meter, say: () => answer(PIECE.wav, { body: { promptFeedback: { blockReason: 'OTHER' } } }), limits: { made: 5, tries: 2, all: 200 } }), said = []
  for (let k = 0; k < 3; k += 1) said.push(await store.make(SLATE, ANA, { wish: 'warm' }).then(() => 'made', ({ message }) => message))
  // each try asks the maker twice when it holds the first one back
  assert.equal(sent.length, 4); assert.deepEqual(charged, [])
  for (const words of said.slice(0, 2)) { assert.match(words, /You were not charged\./); assert.doesNotMatch(words, /used up/) }
  assert.equal(said[2], 'You have used your 2 tries for today. Tries that made no music count too, but you were not charged for them. Try again tomorrow.')
})
test('the maker holds a piece back: it is asked once more for the same mood, as one try and one price, and nobody is told', async () => {
  const no = () => answer(PIECE.wav, { body: { promptFeedback: { blockReason: 'OTHER' } } }), orderOf = ({ options }) => JSON.parse(options.body).contents[0].parts[0].text
  const { charged, meter } = till(), all = world({ meter, say: (n) => (n === 1 ? no() : answer(PIECE.wav)) }), seen = []
  const reads = all.store.make(SLATE, ANA, { wish: 'warm, without drums' })
  for (let k = 0; k < 200 && all.sent.length < 2; k += 1) { const { making, say } = await all.store.read(SLATE, ANA); seen.push([making, say]); await new Promise((next) => { setImmediate(next) }) }
  const made = await reads
  assert.equal(made.music, 'made'); assert.equal(made.say, ''); assert.ok(seen.every(([, say]) => say === undefined), 'nothing but the usual waiting')
  assert.deepEqual(charged, [MUSIC_COST_MICROS]); assert.equal(all.sent.length, 2)
  const mine = all.uses.all.find(({ _id }) => _id.startsWith('ana:')), everyone = all.uses.all.find(({ _id }) => _id.startsWith('all:'))
  assert.deepEqual([mine.made, mine.tries, everyone.tries], [1, 1, 1])
  const [one, two] = all.sent.map(orderOf), a = one.split(' '), b = two.split(' ')
  assert.equal(a.length, b.length); assert.equal(a.filter((word, k) => word !== b[k]).length, 1, 'one word is another one')
  const mood = (words) => /The mood somebody asked for: "([^"]*)"/.exec(words)[1]
  assert.equal(mood(one), mood(two)); assert.equal(/^Instruments.*$/m.exec(one)[0], /^Instruments.*$/m.exec(two)[0]); assert.match(two, /no singing.*No lyrics/)
  // twice is all, whatever comes the second time; and nothing but a refusal is asked again
  for (const [name, say, sent, want] of [['twice', no, 2, 'music_declined'], ['busy then', (n) => (n === 1 ? no() : answer(PIECE.wav, { status: 429 })), 2, 'music_busy'], ['a voice', () => answer(SPOKEN.wav), 1, 'music_voice'], ['busy', () => answer(PIECE.wav, { status: 429 }), 1, 'music_busy']]) {
    const bill = till(), other = world({ meter: bill.meter, say })
    assert.equal(await code(other.store.make(SLATE, ANA, { wish: 'warm' })), want, name)
    assert.equal(other.sent.length, sent, name); assert.deepEqual(bill.charged, [], name); assert.equal(other.uses.all.find(({ _id }) => _id.startsWith('ana:')).made, 0, name)
  }
})
test('both requests of one try share the time of one', async () => {
  const { store, sent } = world({ say: () => answer(PIECE.wav, { body: { promptFeedback: { blockReason: 'OTHER' } } }) })
  assert.equal(await code(store.make(SLATE, ANA, { wish: 'warm' })), 'music_declined')
  assert.equal(sent.length, 2); assert.ok(sent[0].options.signal); assert.equal(sent[0].options.signal, sent[1].options.signal)
})
test('a piece that is there is charged once, and a balance that is empty is said before anything is sent', async () => {
  const charged = [], one = world({ meter: async (order, call) => { const got = await call(); charged.push(order.costMicros); return got } })
  await one.store.make(SLATE, ANA, { wish: 'warm' })
  assert.deepEqual(charged, [MUSIC_COST_MICROS])
  const empty = world({ meter: async () => { throw Object.assign(new Error('no balance'), { error: 'pro-images' }) } })
  assert.equal(await code(empty.store.make(SLATE, ANA, { wish: 'warm' })), 'pro-images')
  assert.equal(empty.sent.length, 0); assert.equal(empty.sounds.all[0].making, undefined); assert.equal(empty.uses.all.find(({ _id }) => _id.startsWith('ana:')).made, 0)
})
test('one at a time for a slate, so many a day for a person, and no more than so many for everybody', async () => {
  let let_ = null
  const slow = world({ say: () => new Promise((done) => { let_ = () => done(answer(PIECE.wav)) }) }), first = slow.store.make(SLATE, ANA, { wish: 'warm' })
  while (!let_) await new Promise((done) => { setImmediate(done) })
  assert.equal((await slow.store.read(SLATE, ANA)).making, true)
  assert.equal(await code(slow.store.make(SLATE, BEN, { wish: 'cold' })), 'music_making')
  let_(); await first
  assert.equal(slow.sent.length, 1)
  const few = world({ limits: { made: 1, tries: 2, all: 2 } })
  await few.store.make(SLATE, ANA, { wish: 'warm' })
  assert.equal(await code(few.store.make(SLATE, ANA, { wish: 'warm' })), 'music_limit')
  await few.store.make({ _id: 's2', userId: 'ana' }, BEN, { wish: 'warm' })
  assert.equal(await code(few.store.make(SLATE, { _id: 'cy' }, { wish: 'warm' })), 'music_limit', 'everybody together')
  assert.equal(few.sent.length, 2)
  few.time.now = new Date('2026-12-24T12:00:00Z')
  assert.equal(await code(few.store.make(SLATE, ANA, { wish: 'warm' })), 'made')
})
test('a new piece takes the place of the old one, which stays its maker\'s and is handed out no more; a removed slate and account leave nothing', async () => {
  const { store, tracks, parts, sounds } = world()
  const one = await store.make(SLATE, BEN, { wish: 'warm' })
  const two = await store.make(SLATE, BEN, { vibe: 'rain' })
  // it was paid for, so it does not go without a word: it is under "Made before" (sound-made-before.test.mjs)
  assert.deepEqual(tracks.all.map(({ _id }) => _id), [one.track.id, two.track.id]); assert.equal(await code(store.part(SLATE, BEN, one.track.id, 0)), 'not_found'); assert.ok((await store.part(SLATE, BEN, two.track.id, 0)).length)
  assert.equal((await store.set(SLATE, ANA, { music: 'own' })).made.name, 'Rainy night', 'the piece stays while another is chosen')
  assert.equal((await store.set(SLATE, ANA, { music: 'made' })).track.id, two.track.id)
  await store.removeAccount('ben')
  assert.equal(parts.all.length, 0); assert.equal((await store.read(SLATE, ANA)).music, 'own')
  await store.make(SLATE, ANA, { wish: 'warm' }); await store.removeSlates(['s1'])
  assert.deepEqual([tracks.all.length, parts.all.length, sounds.all.length], [0, 0, 0])
})
test('a piece has a short name', () => {
  for (const [wish, name] of [['late night, dark and calm', 'late night'], ['warm', 'warm'], ['a very long and winding mood that goes on and on', 'a very long and winding mood'], ['slow, wide, soft', 'slow, wide, soft']]) assert.equal(nameOf(wish), name)
})
test('no words, or only words that are left out: asked again, and nothing is sent', async () => {
  const { store, sent } = world()
  for (const wish of ['', '   ', 'a loud singer']) assert.equal(await code(store.make(SLATE, ANA, { wish })), 'music_words')
  assert.equal(sent.length, 0)
  assert.equal(await code(store.set(SLATE, ANA, { music: 'made' })), 'no_music')
})
test('without a key: sound still works, our own score plays, and one honest line says what is not here', async () => {
  const { store, sent } = world({ provider: () => null })
  const on = await store.set(SLATE, ANA, { on: true, effects: { set: 'wood' } })
  assert.deepEqual([on.on, on.music, on.effects.set, on.canDescribe, on.why], [true, 'own', 'wood', false, MUSIC_REFUSALS.off.message])
  assert.equal(await code(store.make(SLATE, ANA, { wish: 'warm' })), 'music_off'); assert.equal(sent.length, 0)
})

test('the actions: there only where sound is on; who may call them; an agent gets no sound data', async () => {
  const ids = (options) => createAppRegistry({ deps: {}, ...options }).list().map(({ id }) => id).filter((id) => id.endsWith('ound') || id.endsWith('soundPart'))
  assert.deepEqual(ids({ sound: false }), []); assert.deepEqual(ids({ sound: true }).sort(), soundActions.map(({ id }) => id).sort())
  assert.deepEqual(presentationsGetSound.principals, ['person', 'guest', 'agent', 'visitor']); assert.deepEqual(presentationsSoundPart.principals, ['person']); assert.deepEqual(presentationsSetSound.principals, ['person', 'guest', 'agent']); assert.ok(presentationsGetSound.principals.includes('guest'))
  assert.equal(presentationsSetSound.kind, 'write'); assert.equal(presentationsSetSound.scope, 'slates:write')
  const asked = [], slateSound = { read: async () => ({ track: { id: 't' } }), set: async (slate, by, how) => { asked.push(['set', by, how]); return { track: { id: 't' } } }, make: async (slate, by, how) => { asked.push(['make', by, how]); return { track: { id: 't' } } } }
  const ctx = { deps: { slateSound, resolveSlateForUser: async () => ({ slate: SLATE, canRead: true, canEdit: true }) }, resource: SLATE }
  assert.equal((await presentationsGetSound.handler({ kind: 'agent', userId: 'ana' }, {}, ctx)).track, null)
  assert.equal((await presentationsGetSound.handler({ kind: 'person', userId: 'ana' }, {}, ctx)).track.id, 't')
  await presentationsSetSound.handler({ kind: 'person', userId: 'ana' }, { shareId: 'x', describe: 'warm' }, ctx)
  assert.deepEqual(asked, [['make', 'ana', { wish: 'warm', vibe: null }]])
  assert.throws(() => presentationsSetSound.precheck({}, { shareId: 'x' })); assert.throws(() => presentationsSetSound.precheck({}, { shareId: 'x', describe: 'a', vibe: 'warm' }))
})
const KEYED = { projectKey: 'projectlinkkey1234567890' }
/** The registry with a slate of Ana's that others reach: by its project's link (READ or EDIT), by its published talk, or not at all. */
function reached({ link = null, published = false, ...how } = {}) {
  const row = { ...SLATE, shareId: 'x', options: { isPrivate: true } }, all = world(how), asked = []
  const accounts = { ana: ANA, ben: BEN, gus: { _id: 'gus', isAnonymous: true }, stu: { _id: 'stu', classroom: { orgId: 'o2' } } }, who = (id) => accounts[id] ?? null
  const slateSound = Object.fromEntries(['read', 'set', 'make', 'part'].map((name) => [name, (slate, id, ...more) => all.store[name](slate, who(id), ...more)]))
  const resolveSlateForUser = async (shareId, userId, { projectKey = null, inPage = false } = {}) => {
    asked.push([shareId, userId, projectKey, inPage])
    const by = userId === 'ana' ? 'EDIT' : link && projectKey === KEYED.projectKey ? link : null
    return by ? { slate: row, canRead: true, canEdit: by === 'EDIT' } : null
  }
  const deps = { slateSound, resolveSlateForUser, publishedTalkSlate: async (shareId) => (published && shareId === 'x' ? row : null), authorizeTokenForSlate: async () => ({ slate: row, authorized: false }) }
  const registry = createAppRegistry({ deps, sound: true, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => +all.time.now }) }), methods = ddpMethodsFor(registry, registry.list(), { makeError: (error, words) => Object.assign(new Error(words), { code: error }), loadUser: async (id) => who(id), scopes: ['slates:read', 'slates:write'] })
  const call = (userId, id, input = {}, options = undefined) => methods[`presentations.${id}`].call({ userId, connection: {}, unblock() {} }, { shareId: 'x', ...input }, options)
  return { ...all, call, asked, registry }
}
test('by a project\'s link: they hear what the owner turned on, a guest and somebody signed out our own; without the link nothing', async () => {
  const { call } = reached({ link: 'READ' })
  const made = await call('ana', 'setSound', { describe: 'warm' })
  const seen = await call('ben', 'getSound', {}, KEYED)
  assert.deepEqual([seen.on, seen.music, seen.track.id], [true, 'made', made.track.id])
  assert.ok((await call('ben', 'soundPart', { id: made.track.id, index: 0 }, KEYED)).data.length > 1000)
  for (const userId of ['gus', 'stu', null]) { const own = await call(userId, 'getSound', {}, KEYED); assert.deepEqual([own.on, own.music, own.made, own.track], [true, 'own', null, null], String(userId)) }
  assert.equal(await code(call('stu', 'soundPart', { id: made.track.id, index: 0 }, KEYED)), 'not_found')
  for (const userId of ['ben', 'gus', null]) assert.equal(await code(call(userId, 'getSound')), 'not_found', String(userId))
  assert.equal(await code(call('ben', 'setSound', { on: false }, KEYED)), 'forbidden')
})
test('by a project\'s link that lets them edit: they may turn it on and choose, and only people by name may have a piece made', async () => {
  const { call, sent } = reached({ link: 'EDIT' })
  assert.equal((await call('ben', 'setSound', { on: true, level: -1 }, KEYED)).on, true)
  const seen = await call('ben', 'getSound', {}, KEYED)
  assert.equal(seen.canDescribe, false); assert.match(seen.why, /by name/)
  for (const ask of [{ describe: 'warm' }, { vibe: 'rain' }, { on: false, describe: 'warm' }]) assert.equal(await code(call('ben', 'setSound', ask, KEYED)), 'own_right_required')
  assert.equal(sent.length, 0); assert.equal((await call('ana', 'getSound')).on, true, 'what came with it was not done either'); assert.equal((await call('ana', 'getSound')).canDescribe, true)
})
test('one press that is sent again is one request and one price, also when its piece takes longer than the registry waits', async () => {
  const charged = [], waits = [], meter = async (order, call) => { const got = await call(); charged.push(order.ref); return got }
  const { call, sent, uses, tracks, time } = reached({ meter, say: (n) => (n > 1 ? answer(PIECE.wav) : new Promise((done) => { waits.push(() => done(answer(PIECE.wav))) })) }), press = { idempotencyKey: 'press-1' }, asks = () => call('ana', 'setSound', { describe: 'warm' }, press)
  const later = (seconds) => { time.now = new Date(+time.now + seconds * 1000) }
  const first = asks(); while (!waits.length) await new Promise((done) => { setImmediate(done) })
  later(70); assert.equal(await code(asks()), 'music_making', 'sent again after more than a minute, while it is made')
  waits[0](); const made = await first
  later(5); const again = await asks()
  assert.equal(again.track.id, made.track.id); assert.equal(again.music, 'made'); assert.equal(again.making, false)
  assert.equal((await call('ana', 'getSound')).making, false, 'the slate is free again')
  assert.deepEqual([(await asks()).track.id, sent.length, charged.length, uses.all.find(({ _id }) => _id.startsWith('ana:')).made, tracks.all.length], [made.track.id, 1, 1, 1, 1])
  // another press is another piece, also for the same words
  const next = await call('ana', 'setSound', { describe: 'warm' }, { idempotencyKey: 'press-2' }); assert.notEqual(next.track.id, made.track.id); assert.equal(charged.length, 2)
})
test('a published talk is heard by whoever plays it, from its page only', async () => {
  const on = reached({ published: true }), made = await on.call('ana', 'setSound', { describe: 'warm' })
  assert.equal((await on.call('ben', 'getSound')).track.id, made.track.id); assert.ok((await on.call('ben', 'soundPart', { id: made.track.id, index: 0 })).data)
  for (const userId of ['gus', null]) assert.deepEqual([(await on.call(userId, 'getSound')).on, (await on.call(userId, 'getSound')).music], [true, 'own'])
  await assert.rejects(on.registry.run(null, 'presentations.getSound', { shareId: 'x' }), 'a visitor without the page reads a public slate only')
  assert.equal(await code(on.call('ben', 'setSound', { on: false })), 'not_found')
  const off = reached(); await off.call('ana', 'setSound', { on: true }); assert.equal(await code(off.call(null, 'getSound')), 'not_found')
})
test('describe finds it by what people call it, first, and only where sound is on', async () => {
  const { buildClientManifest, describeClient } = await import('../web/app/server/actions/client-render.mjs')
  const [on, off] = [true, false].map((sound) => buildClientManifest(createAppRegistry({ deps: {}, solids: true, sound }))), found = (manifest, q) => describeClient(manifest, { q }).methods.map(({ name }) => name)
  for (const q of ['add music', 'background music', 'soundtrack', 'mute', 'turn the sound off', 'make the music louder', 'volume', 'sound effects', 'transition sounds', 'presentation audio', 'sounds between slides', 'background song']) {
    assert.deepEqual(found(on, q).slice(0, 2).sort(), ['presentations.getSound', 'presentations.setSound'], q)
    assert.ok(!found(off, q).some((name) => /sound/i.test(name)), q)
  }
  // audio alone is a call's too (huddle.link): one of the first three then
  assert.deepEqual(found(on, 'audio').slice(0, 3).sort(), ['huddle.link', 'presentations.getSound', 'presentations.setSound'])
  assert.doesNotMatch(JSON.stringify(off), /getSound|setSound|soundPart|presentation_sound/)
})
test('the key is read in one file, under its own name, and never written to the page', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.doesNotMatch(read('server/sound/flag.js'), /KEY|settings\.music/)
  assert.doesNotMatch(read('server/sound/meteor.js'), /GOOGLE|process\.env\.\w/)
})
