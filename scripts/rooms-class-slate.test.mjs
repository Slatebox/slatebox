// A room for phones on a class's slate is a classroom room: the server says so from the slate and its class, by the app's own
// methods, whoever opens it, by whatever door, and whatever they ask for.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/rooms-class-slate.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepTokens } from './token-rows.mjs'

process.env.SLATEBOX_ROOMS = '1'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Accounts } = await import('meteor/accounts-base')
const { db } = meteor
let made = 0
Accounts.createUserAsync = async ({ email, profile, ...more }) => { const _id = `made${(made += 1)}`; await db.users.insertOne({ _id, profile, emails: email ? [{ address: email, verified: false }] : [], ...(more.classroom && { classroom: more.classroom }) }); return _id }
await import('../web/app/server/permissions.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { rosters } = await import('../web/app/server/roster/meteor.js')
const { rooms } = await import('../web/app/server/rooms/meteor.js')
const { isGeneratedNickname } = await import('../web/app/imports/api/common/rooms/lifetime.mjs')

meteor.Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => id.startsWith('rooms.')), {
  makeError: (code, reason, details) => Object.assign(new Error(reason), { error: code, reason, details }),
  loadUser: (userId) => db.users.findOne({ _id: userId }),
  scopes: ['slates:read', 'slates:write'],
}))
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const teacher = { kind: 'person', userId: 'teacher' }
const scopes = ['slates:read', 'slates:write', 'slates:delete', 'projects:read']
let row
const slate = (_id, userId, more) => db.slates.insertOne({ _id, shareId: `s-${_id}`, userId, orgId: 'A', projectId: null, revision: 1, options: { id: _id, name: _id, isPrivate: true }, nodes: [], ...more })
beforeEach(() => quiet(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'A', createdByUserId: 'teacher' })
  for (const _id of ['teacher', 'sam']) await db.users.insertOne({ _id, orgId: 'A', isOrgOwner: _id === 'teacher', teams: [{ orgId: 'A', owner: _id === 'teacher', via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })
  await db.users.insertOne({ _id: 'pupil', orgId: 'A', teams: [{ orgId: 'A', via: 'roster' }], classroom: { student: true }, profile: { firstName: 'P' } })
  await rosters.createClass(teacher, { name: 'Room 4', namesText: 'Maya Rivera\nNoah Khan', ages: '13+' })
  row = await db.rosterClasses.findOne({})
  await db.projects.insertOne({ _id: 'folder', rootId: row.projectId, parentId: row.projectId, ownerId: 'teacher', orgId: row.orgId, name: 'Unit 1' })
  await slate('lesson', 'teacher', { projectId: row.projectId, orgId: row.orgId })
  await slate('unit', 'teacher', { projectId: 'folder', orgId: row.orgId })
  await slate('by-sam', 'sam', { projectId: row.projectId, orgId: row.orgId })
  await slate('pupils', 'pupil')
  await slate('copy', 'teacher', { classCopy: true })
  // one slate handed to two classes elsewhere, in no class of this server's
  await slate('handed', 'teacher')
  await db.classroomPosts.insertMany([{ _id: 'p1', target: 's-handed', courseId: 'c1' }, { _id: 'p2', target: 's-handed', courseId: 'c2' }])
  await slate('own', 'teacher')
}))
const CLASS_SLATES = { lesson: 'teacher', unit: 'teacher', 'by-sam': 'sam', pupils: 'pupil', copy: 'teacher', handed: 'teacher' }
const run = (principal, id, input, options) => quiet(() => registry.run({ scopes, ...principal }, id, input, options)).then((answer) => answer?.body ?? answer)
const page = (userId, input) => quiet(() => meteor.call('rooms.open', { userId }, input))
const DOORS = {
  'the presenter\'s page': (userId, input) => page(userId, input).then((answer) => answer?.body ?? answer),
  'the API and scripts, as the person': (userId, input) => run({ kind: 'person', userId }, 'rooms.open', input, { surface: 'http' }),
  'an agent\'s tool': async (userId, input) => {
    // (a class has a team of its own: the token is one made there, with that team open)
    const agent = { kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'agent', scopes }, { orgId } = await db.slates.findOne({ shareId: input.shareId })
    await db.users.updateOne({ _id: userId }, { $set: { orgId } })
    await keepTokens(db, agent)
    return run(agent, 'rooms.open', input, { surface: 'mcp' })
  },
  'the store itself': async (userId, { shareId, settings }) => rooms.open({ slate: await db.slates.findOne({ shareId }), hostUserId: userId, settings }),
}
const SAYS = { 'nothing': {}, 'that it is none': { settings: { classroom: false, use: 'workshop', identity: 'nickname', moderated: false } } }
const ways = async (opened) => ({ code: opened.code, k: opened.link.split('#k=')[1] })
const left = async (roomId) => (await Promise.all(['roomSeats', 'roomResponses', 'roomTallies', 'roomQuestions'].map((name) => db[name].countDocuments({ roomId })))).reduce((a, b) => a + b, 0)
const poll = { activity: { id: 'q1', kind: 'poll', publicPart: { question: 'Which?', options: ['a', 'b'] } } }

for (const [door, open] of Object.entries(DOORS)) for (const [said, extra] of Object.entries(SAYS)) test(`a room on a class's slate, by ${door}, which says ${said}: made-up names, no typed text, nothing left when it ends`, async () => {
  for (const [id, who] of Object.entries(CLASS_SLATES)) {
    // (a student account has no token that acts)
    if (who === 'pupil' && door === 'an agent\'s tool') { await assert.rejects(open(who, { shareId: `s-${id}`, ...extra }), { status: 401 }); continue }
    const opened = await open(who, { shareId: `s-${id}`, ...extra }), { roomId } = opened.room
    assert.deepEqual([opened.room.classroom, opened.room.settings.classroom, opened.room.settings.moderated, opened.room.settings.freeText], [true, true, true, false], id)
    const { seat, token } = await rooms.join({ ...(await ways(opened)), nickname: 'Maya Rivera' })
    assert.ok(said === 'nothing' ? seat.nickname === null : isGeneratedNickname(seat.nickname), id)
    await assert.rejects(rooms.rename(roomId, token, 'Maya Rivera'), { code: 'names_off' })
    await assert.rejects(rooms.ask(roomId, token, 'Why is mine wrong?'), { code: 'questions_off' })
    await rooms.openActivity(roomId, who, poll)
    assert.ok(await left(roomId) > 0)
    await rooms.end(roomId, who)
    assert.equal(await left(roomId), 0, id)
  }
  const own = await open('teacher', { shareId: 's-own', ...extra })
  assert.equal(own.room.classroom, false, 'a slate of no class is as before')
  await rooms.join({ ...(await ways(own)), nickname: 'Ana' }); await rooms.end(own.room.roomId, 'teacher')
  assert.equal(await left(own.room.roomId), 1)
})

test('typed questions stay the teacher\'s to turn on, and wait for their look', async () => {
  const opened = await DOORS['an agent\'s tool']('teacher', { shareId: 's-lesson', settings: { freeText: true, moderated: false } })
  const { token } = await rooms.join(await ways(opened))
  assert.equal((await rooms.ask(opened.room.roomId, token, 'Can we go again?')).status, 'pending')
})

// a room on the slate without the mark: the slate is put into its class once the room is open
const unmarked = async (id, userId = 'teacher', settings = { identity: 'nickname', moderated: false }) => {
  const { projectId, orgId } = await db.slates.findOne({ _id: id })
  await db.slates.updateOne({ _id: id }, { $set: { projectId: null, orgId: 'A' } })
  const opened = await rooms.open({ slate: { _id: id, shareId: `s-${id}` }, hostUserId: userId, settings, inPage: true })
  await db.slates.updateOne({ _id: id }, { $set: { projectId, orgId } })
  return { roomId: opened.room.roomId, ...(await ways(opened)) }
}

test('a room that is open already: at the next look it is a classroom room, its typed names gone, its questions back with the teacher', async () => {
  const room = await unmarked('lesson'), other = await unmarked('own')
  assert.equal((await db.rooms.findOne({ _id: room.roomId })).classroom, false)
  for (const { code, k } of [room, other]) await rooms.join({ code, k, nickname: 'Maya Rivera' })
  const before = await rooms.join({ code: room.code, k: room.k, nickname: 'Noah' })
  await rooms.ask(room.roomId, before.token, 'Is this shown?')
  await quiet(() => rooms.sweep())
  const now = await db.rooms.findOne({ _id: room.roomId })
  assert.deepEqual([now.live, now.classroom, now.settings.moderated, now.settings.freeText], [true, true, true, false])
  for (const { nickname } of await db.roomSeats.find({ roomId: room.roomId }).toArray()) assert.ok(isGeneratedNickname(nickname), nickname)
  assert.deepEqual((await db.roomQuestions.find({ roomId: room.roomId }).toArray()).map((q) => q.status), ['pending'])
  const late = await rooms.join({ code: room.code, k: room.k, nickname: 'Maya Rivera' }) // (the code on the screen goes on working)
  assert.ok(isGeneratedNickname(late.seat.nickname))
  assert.deepEqual([(await db.rooms.findOne({ _id: other.roomId })).classroom, (await db.roomSeats.findOne({ roomId: other.roomId })).nickname], [false, 'Maya Rivera'])
  // out of the class while it is open: it stays one
  await db.slates.updateOne({ _id: 'lesson' }, { $set: { projectId: null, orgId: 'A' } })
  await quiet(() => rooms.sweep()); await rooms.end(room.roomId, 'teacher')
  assert.equal(await left(room.roomId), 0)
})

test('one that ends before that look, or ended before, or whose slate went to the trash: its data goes too, and an ordinary one keeps its day', async () => {
  const ends = await unmarked('lesson'), ended = await unmarked('unit'), binned = await unmarked('by-sam', 'sam'), own = await unmarked('own')
  for (const { code, k } of [ends, ended, binned, own]) await rooms.join({ code, k, nickname: 'Maya' })
  await rooms.end(ends.roomId, 'teacher')
  assert.equal(await left(ends.roomId), 0)
  for (const { roomId } of [ended, own]) await db.rooms.updateOne({ _id: roomId }, { $set: { status: 'ended', endedAt: Date.now(), classroom: false }, $unset: { live: '' } })
  for (const id of ['by-sam', 'own']) {
    const slate = await db.slates.findOne({ _id: id })
    await db.slates.deleteOne({ _id: id }); await db.slateTrash.insertOne({ _id: id, shareId: slate.shareId, userId: slate.userId, orgId: slate.orgId, projectId: slate.projectId, slate })
  }
  await quiet(() => rooms.sweep())
  assert.deepEqual([await left(ended.roomId), await left(binned.roomId), await left(own.roomId)], [0, 0, 1])
  assert.equal((await db.rooms.findOne({ _id: own.roomId })).classAsked, true, 'asked once')
})

test('a class whose teacher ended it: no room opens on a slate that goes with it, and the open ones are gone with their data', async () => {
  await db.slateEvents.insertOne({ _id: 'e1', slateId: 'lesson', actor: { userId: 'pupil' } }) // (a student wrote on it: it goes with the class)
  await db.slates.updateOne({ _id: 'lesson' }, { $set: { revision: 2, studentTouched: true } })
  const opened = await page('teacher', { shareId: 's-lesson' }).then((answer) => answer?.body ?? answer)
  await rooms.join(await ways(opened))
  await quiet(async () => { const { name, key } = await rosters.classEnding(teacher, row._id); return rosters.endClass(teacher, { classId: row._id, name, key }) })
  const now = await db.slates.findOne({ _id: 'lesson' })
  assert.ok(now.wentWithClass)
  for (const open of [DOORS['the presenter\'s page'], DOORS['an agent\'s tool']]) await assert.rejects(open('teacher', { shareId: 's-lesson' }), (error) => (error.code ?? error.error) === 'class_ended')
  assert.equal((await db.rooms.findOne({ _id: opened.room.roomId })).status, 'ended')
  assert.equal(await left(opened.room.roomId), 0)
})

test('whether it is a class\'s cannot be read: no room opens, none ends as an ordinary one, and the sweep goes on with the others', async () => {
  const room = await unmarked('lesson'), other = await unmarked('own')
  await rooms.join({ code: room.code, k: room.k, nickname: 'Maya' })
  await db.rooms.updateOne({ _id: other.roomId }, { $set: { lastActiveAt: 1, createdAt: 1 } })
  const real = db.projects.findOne
  db.projects.findOne = async () => { throw new Error('no answer') }
  try {
    await assert.rejects(rooms.open({ slate: { _id: 'unit', shareId: 's-unit' }, hostUserId: 'teacher' }), { status: 503, code: 'try_again' })
    await assert.rejects(rooms.end(room.roomId, 'teacher'), /no answer/)
    await assert.rejects(quiet(() => rooms.sweep()), /no answer/)
  } finally { db.projects.findOne = real }
  const [mine, theirs] = await Promise.all([room, other].map(({ roomId }) => db.rooms.findOne({ _id: roomId })))
  assert.deepEqual([mine.live, theirs.status], [true, 'ended'])
  await quiet(() => rooms.sweep())
  assert.equal((await db.rooms.findOne({ _id: room.roomId })).classroom, true)
})

test('a server that stops between the end of a room and its data, and a slate that cannot be read: the next look does the rest, for every other room too', async () => {
  const cut = (await DOORS['the store itself']('teacher', { shareId: 's-lesson' })), marked = await unmarked('unit'), blind = await unmarked('by-sam', 'sam')
  await rooms.join(await ways(cut)); for (const { code, k } of [marked, blind]) await rooms.join({ code, k, nickname: 'Maya' })
  const real = db.roomSeats.deleteMany
  db.roomSeats.deleteMany = async () => { throw new Error('stopped') }
  try { await assert.rejects(rooms.end(cut.room.roomId, 'teacher'), /stopped/) } finally { db.roomSeats.deleteMany = real }
  assert.ok(await left(cut.room.roomId) > 0)
  for (const { roomId } of [blind, marked]) await db.rooms.updateOne({ _id: roomId }, { $set: { status: 'ended', classroom: false }, $unset: { live: '' } })
  const find = db.slates.findOne
  db.slates.findOne = async (query, ...more) => { if (query?._id === 'by-sam') throw new Error('no answer'); return find.call(db.slates, query, ...more) }
  try { await assert.rejects(quiet(() => rooms.sweep()), /no answer/) } finally { db.slates.findOne = find }
  assert.deepEqual([await left(cut.room.roomId), await left(marked.roomId), await left(blind.roomId)], [0, 0, 1])
  await quiet(() => rooms.sweep())
  assert.equal(await left(blind.roomId), 0)
})

const later = async (ms, fn) => { const real = Date.now; Date.now = () => real() + ms; try { return await quiet(fn) } finally { Date.now = real } }
test('an end cut short, and an answer or a question that was on its way: the room is still there to find them by, and the sweep clears once more', async () => {
  const opened = await DOORS['the store itself']('teacher', { shareId: 's-lesson', settings: { freeText: true } }), { roomId } = opened.room
  await rooms.join(await ways(opened))
  await rooms.end(roomId, 'teacher')
  const row = await db.rooms.findOne({ _id: roomId })
  assert.equal(row.expiresAt.getTime() - row.endedAt, 60 * 60 * 1000, 'the row, which holds none of their words, stays an hour')
  // written after the clearing, by requests that had read the room before
  const late = { roomId, expiresAt: new Date(Date.now() + 36 * 60 * 60 * 1000) }
  await db.roomResponses.insertOne({ _id: 'late', ...late }); await db.roomQuestions.insertOne({ _id: 'late', text: 'Why?', status: 'pending', ...late })
  await quiet(() => rooms.sweep())
  assert.equal(await left(roomId), 0)
  await db.roomResponses.insertOne({ _id: 'later', ...late })
  await later(61_000, () => rooms.sweep())
  assert.equal(await left(roomId), 0, 'a sweep right after the end is not the last one')
  assert.equal((await db.rooms.findOne({ _id: roomId })).classAsked, true, 'then it is done with')
  // the row's own time comes, and MongoDB takes what is left by its date: cut short before the clearing, their data has the end as its date
  const cut = await DOORS['the store itself']('teacher', { shareId: 's-unit' })
  await rooms.join(await ways(cut))
  const real = db.roomSeats.deleteMany
  db.roomSeats.deleteMany = async () => { throw new Error('stopped') }
  try { await assert.rejects(rooms.end(cut.room.roomId, 'teacher'), /stopped/) } finally { db.roomSeats.deleteMany = real }
  assert.ok((await db.roomSeats.findOne({ roomId: cut.room.roomId })).expiresAt <= Date.now())
})

test('a name typed, or a question shown, in the very moment a room is marked goes at the next sweep; what the teacher chose to show stays', async () => {
  const room = await unmarked('lesson'), { token, seat } = await rooms.join({ code: room.code, k: room.k, nickname: 'Maya' })
  const { id: chosen } = await rooms.ask(room.roomId, token, 'Shown by the teacher?')
  await quiet(() => rooms.sweep())
  await rooms.moderateQuestion(room.roomId, 'teacher', chosen, 'shown')
  await db.roomSeats.updateOne({ _id: seat._id }, { $set: { nickname: 'Maya Rivera' } }) // (rename and ask, which had read the room before)
  await db.roomQuestions.insertOne({ _id: 'late', roomId: room.roomId, text: 'Why?', status: 'shown', votes: 0, voters: [], at: Date.now() })
  await quiet(() => rooms.sweep())
  assert.ok(isGeneratedNickname((await db.roomSeats.findOne({ _id: seat._id })).nickname))
  assert.deepEqual([(await db.roomQuestions.findOne({ _id: 'late' })).status, (await db.roomQuestions.findOne({ _id: chosen })).status], ['pending', 'shown'])
  const { rev } = await db.rooms.findOne({ _id: room.roomId })
  await quiet(() => rooms.sweep())
  assert.equal((await db.rooms.findOne({ _id: room.roomId })).rev, rev, 'and then it is left alone')
})

test('every room is opened by the one store that asks, and the server gives it the rule', () => {
  const root = new URL('../', import.meta.url), found = { opens: [], writes: [], stores: [] }
  for (const dir of ['web/app/server', 'web/app/imports', 'enterprise']) for (const name of readdirSync(new URL(dir, root), { recursive: true })) {
    if (!/\.(mjs|js|jsx)$/.test(name) || /node_modules|\/generated\/|\/dist\/|\.test\./.test(name)) continue
    const code = readFileSync(new URL(`${dir}/${name}`, root), 'utf8')
    if (/\broomsOf\(deps\)\.open\(|\brooms\.open\(\{/.test(code)) found.opens.push(name)
    if (!name.endsWith('growth/together-core.mjs') && /\b(?:rooms|Rooms|Rooms\.rawCollection\(\))\.insert(?:One|Async|Many)?\(/.test(code)) found.writes.push(name)
    if (/= createRooms\(/.test(code)) found.stores.push(name)
  }
  assert.deepEqual(found, { opens: ['actions/rooms.mjs'], writes: ['rooms/core.mjs'], stores: ['rooms/meteor.js'] })
  assert.match(readFileSync(new URL('web/app/server/rooms/meteor.js', root), 'utf8'), /^  ofClass: slateOfClass,$/m)
})
