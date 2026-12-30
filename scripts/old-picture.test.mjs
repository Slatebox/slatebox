// The picture last taken of a slate, and a quiz that has stood on it since then or before: whoever only reads the slate is
// given a picture of the slate as it is now, and a slate that never had a quiz keeps its picture. (server/common/past-quizzes.mjs,
// picture-look.mjs, learn/check-copy.mjs) All names here are made up.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/old-picture.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import 'slateboxjs/workshops/behaviour'
import { STATION_BUILDERS } from '../web/app/imports/api/common/learn/course-stations.mjs'
import { createPublicPreview } from '../enterprise/server/slack/preview.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/slates.js')
const { checkCopies } = await import('../web/app/server/learn/check-copy-meteor.js')
const { slateShareImage, slateShareText } = await import('../web/app/server/common/share-image.mjs')
const { createPictureLook } = await import('../web/app/server/common/picture-look.mjs')
const { createPictureQuizzes, quizzesOn } = await import('../web/app/server/common/past-quizzes.mjs')
const { db } = meteor, STORE = 'https://files.x.example', of = (id, at = 1766900000000) => `${STORE}/2026/12/${id}_${at}.png`

const quiz = STATION_BUILDERS.rank({ prompt: 'x', title: 'What comes first?', kind: 'rank', items: ['Sow', 'Reap', 'Mill'], answer: ['Sow', 'Reap', 'Mill'] }).model
const team = { ...quiz, behaviour: { ...quiz.behaviour, rules: quiz.behaviour.rules.filter(({ kind }) => kind !== 'answer') } }
const board = (workshop) => ({ revision: 1, model: { kind: 'workshop', version: 1, workshop } })
const slate = (id, more = {}) => ({ _id: id, shareId: `share${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 5, nodes: [{ options: { id: 'n1', text: 'The mill', xPos: 0, yPos: 0, width: 200, height: 80 } }], options: { id, name: 'Mill Street', isPublic: true, staticImage: of(id), staticImageTimestamp: 1 }, ...more })
const as = (userId) => ({ userId }), PICTURE = /static(?:Frame)?Image"/
const open = (who, id) => meteor.call('slates.open', as(who), { shareId: `share${id}` })
/** Everything somebody who only reads the slate is given of it. */
const given = async (id) => JSON.stringify([await checkCopies.start(await db.slates.findOne({ _id: id })), await checkCopies.forReader(await db.slates.findOne({ _id: id })), await open(null, id), await open('gus', id), await open('sue', id), (await meteor.call('slates.open', as('amy'), { type: 'team' })).slates.find((row) => row._id === id)])

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([['owner', 'A'], ['amy', 'A'], ['sue', 'B'], ['gus', null]].map(([_id, orgId]) => ({ _id, orgId, isAnonymous: _id === 'gus', teams: orgId ? [{ orgId, via: 'invite' }] : [], profile: { firstName: _id }, emails: orgId ? [{ address: `${_id}@example.com`, verified: true }] : [] })))
})

test('a picture says which quizzes stood on the slate; once one of them is gone, or no quiz any more, nobody who only reads gets it', async () => {
  assert.deepEqual(quizzesOn(slate('q', { creative: board(quiz), boards: { b2: board(team), b3: board(quiz) } })), ['main', 'b3'])
  await db.slates.insertMany([slate('gone', { pictureQuizzes: ['main'] }), slate('team', { pictureQuizzes: ['main'], creative: board(team) }), slate('plain', { pictureQuizzes: [] }), slate('left', { pictureQuizzes: ['main', 'b2'], creative: board(quiz) })])
  for (const [id, has] of Object.entries({ gone: false, team: false, plain: true, left: false })) {
    assert.equal(PICTURE.test(await given(id)), has, id)
    assert.equal((await open('owner', id)).slateBase.options.staticImage, of(id), 'whoever may edit it has it')
  }
})

test('a picture that says nothing of it: worked out once, from what is stored, and kept with it', async () => {
  await db.slates.insertMany(['never', 'tried', 'logged', 'version', 'typed'].map((id) => slate(id)).concat(slate('stays', { creative: board(team) })))
  await db.learnAttempts.insertOne({ _id: 'a', slateId: 'tried', boardId: 'main', learner: 'x' })
  const row = (slateId, revision, fields) => ({ _id: `${slateId}:${revision}`, slateId, revision, fields })
  await db.slateEvents.insertMany([row('logged', 2, ['workshop.quiz']), row('logged', 3, ['boards.b2.model']), row('typed', 2, ['options.name']), row('stays', 2, ['workshop.title'])])
  await db.slateSnapshots.insertMany([{ _id: 'v', slateId: 'version', userId: 'owner', created: new Date(), snapshot: JSON.stringify({ nodes: [{ options: { id: 'card-x', text: 'Sow' } }] }) }, { _id: 'w', slateId: 'never', userId: 'owner', created: new Date(), snapshot: JSON.stringify({ nodes: [{ options: { id: 'n1' } }] }) }])
  for (const [id, has] of Object.entries({ never: true, tried: false, logged: false, version: false, typed: true, stays: true })) assert.equal(PICTURE.test(await given(id)), has, id)
  const kept = Object.fromEntries((await db.slates.find({}).toArray()).map(({ _id, pictureQuizzes }) => [_id, pictureQuizzes]))
  assert.deepEqual(kept, { never: [], tried: ['main'], logged: ['main', 'b2'], version: ['main'], typed: [], stays: [] })
  // (asked once: what is stored since does not change it, and is not read again)
  await db.learnAttempts.insertOne({ _id: 'b', slateId: 'never', boardId: 'main', learner: 'x' })
  assert.ok(PICTURE.test(await given('never')))
})

test('a slate whose own notes an agent named like a board\'s cards keeps its picture; one that had a quiz besides does not', async () => {
  const named = [{ options: { id: 'card-1', text: 'Pack the server room', xPos: 0, yPos: 0, width: 200, height: 80 } }, { options: { id: 'lane-2', text: 'Move the desks', xPos: 300, yPos: 0, width: 200, height: 80 } }]
  await db.slates.insertMany([slate('own', { nodes: named }), slate('both', { nodes: named })])
  const version = (slateId, ids) => ({ _id: `v-${slateId}`, slateId, userId: 'owner', created: new Date(), snapshot: JSON.stringify({ nodes: ids.map((id) => ({ options: { id } })) }) })
  await db.slateSnapshots.insertMany([version('own', ['card-1', 'lane-2']), version('both', ['card-1', 'lane-2', 'column-ranked', 'lane-ranked', 'card-sow'])])
  assert.deepEqual([PICTURE.test(await given('own')), PICTURE.test(await given('both'))], [true, false])
  assert.deepEqual((await db.slates.find({}).toArray()).map(({ pictureQuizzes }) => pictureQuizzes), [[], ['main']])
})

test('a long list asks about a few old pictures at a time, and one that could not be read in time rests', async () => {
  let now = 0, most = 0, reads = 0, time = 0, fails = false
  const slow = async () => { now += 1; reads += 1; most = Math.max(most, now); await new Promise((done) => { setTimeout(done, 5) }); now -= 1; if (fails) throw new Error('time limit'); return [] }
  const kept = new Map()
  const make = (more) => createPictureQuizzes({ slates: { findOne: async ({ _id }) => slate(_id), updateOne: async ({ _id }, { $set }) => { kept.set(_id, $set.pictureQuizzes) } }, attempts: { distinct: slow }, events: { distinct: async () => [] }, versions: { findOne: async () => null }, now: () => time, ...more })
  const all = Array.from({ length: 60 }, (_, n) => slate(`s${n}`)), quizzes = make()
  assert.deepEqual([...new Set((await Promise.all(all.map(quizzes))).map(String))], [''], 'each is answered')
  assert.deepEqual([most, reads, kept.size], [8, 60, 60])
  // (the last in a long line waits no longer than a question may take: no picture this time, and the next look asks)
  const short = make({ maxTimeMS: 8, most: 1 }), told = await Promise.all(all.slice(0, 9).map(short))
  assert.ok(told.some((one) => one[0] === 'unknown') && told.some((one) => !one.length))
  assert.deepEqual(await short(all[8]), [])
  fails = true; reads = 0
  for (let n = 0; n < 5; n += 1) assert.deepEqual(await quizzes(slate('big')), ['unknown'])
  assert.equal(reads, 1)
  fails = false; time += 10 * 60 * 1000
  assert.deepEqual(await quizzes(slate('big')), [])
})

// (a drawer that takes `ms`, and counts how many are at work at once)
const looks = ({ ms = 5, fails = false, ...more } = {}) => {
  const seen = { drawn: [], now: 0, most: 0 }
  const look = createPictureLook({ start: checkCopies.start, base: () => STORE, ...more, async draw({ _id }) {
    seen.now += 1; seen.most = Math.max(seen.most, seen.now); seen.drawn.push(_id)
    await new Promise((resolve) => { setTimeout(resolve, ms) })
    seen.now -= 1
    if (fails) throw new Error('no drawing')
    await db.slates.updateOne({ _id }, { $set: { 'options.staticImage': of(_id, 2), pictureQuizzes: [] } })
    return of(_id, 2)
  } })
  return { look, seen }
}
const row = (id) => db.slates.findOne({ _id: id })

test('a link\'s card: the new picture if it is there in time, else none for now, and the real one at the next look', async () => {
  await db.slates.insertMany([slate('one', { pictureQuizzes: ['main'] }), slate('two', { pictureQuizzes: ['main'] }), slate('fine', { pictureQuizzes: [] }), slate('quiz', { pictureQuizzes: ['main'], creative: board(quiz) }), slate('none', { options: { id: 'none', name: 'x', isPublic: true } }), slate('shut', { pictureQuizzes: ['main'], options: { ...slate('shut').options, isPublic: false } })])
  const quick = looks()
  assert.deepEqual(await quick.look(await row('one'), { wait: true }), { url: of('one', 2), soon: false })
  for (const [id, url] of [['fine', of('fine')], ['quiz', null], ['none', null], ['shut', null]]) assert.deepEqual(await quick.look(await row(id), { wait: true }), { url, soon: false }, id)
  assert.deepEqual(quick.seen.drawn, ['one'])
  const slow = looks({ ms: 60, waitMs: 10 })
  assert.deepEqual(await slow.look(await row('two'), { wait: true }), { url: null, soon: true })
  assert.deepEqual(await slow.look(await row('two')), { url: null, soon: true }, 'a person who opens the page waits for no picture')
  await new Promise((resolve) => { setTimeout(resolve, 120) })
  assert.deepEqual(await slow.look(await row('two'), { wait: true }), { url: of('two', 2), soon: false })
  assert.deepEqual(slow.seen.drawn, ['two'], 'drawn once, however many ask')
})

test('forty old pictures: a list draws none of them; forty links looked at together draw one at a time, and few wait', async () => {
  const ids = Array.from({ length: 40 }, (_, n) => `s${n}`)
  await db.slates.insertMany(ids.map((id) => slate(id, { pictureQuizzes: ['main'] })))
  const { look, seen } = looks()
  const { slates } = await meteor.call('slates.open', as('amy'), { type: 'team' })
  assert.equal(slates.length, 40); assert.ok(!PICTURE.test(JSON.stringify(slates))); assert.equal(seen.drawn.length, 0)
  const all = await Promise.all((await Promise.all(ids.map(row))).map((one) => look(one)))
  assert.ok(all.every(({ url, soon }) => url === null && soon))
  await new Promise((resolve) => { setTimeout(resolve, 200) })
  assert.deepEqual([seen.most, seen.drawn.length], [1, 8])
  // one that cannot be drawn is not tried again at every look
  const broken = looks({ fails: true })
  for (let n = 0; n < 5; n += 1) await broken.look(await row('s30'), { wait: true })
  assert.equal(broken.seen.drawn.length, 1)
})

test('Slack\'s preview has the same picture, and no mail has one of a slate', async () => {
  await db.slates.insertMany([slate('one', { pictureQuizzes: ['main'] }), slate('fine', { pictureQuizzes: [] })])
  const { look } = looks(), preview = createPublicPreview({ publicSlate: (shareId) => db.slates.findOne({ shareId }), slateShareText, storedFileBase: () => STORE, slateShareImage: async (one) => (await look(one, { wait: true })).url })
  assert.equal((await preview('canvas', 'shareone')).imageUrl, of('one', 2)); assert.equal((await preview('canvas', 'sharefine')).imageUrl, of('fine'))
  assert.equal(slateShareImage(await checkCopies.start(slate('one', { pictureQuizzes: ['main'] })), STORE), null)
  for (const file of ['email/templates.mjs', 'sharing/email-invites-meteor.js', 'tips/mail.mjs']) assert.doesNotMatch(readFileSync(new URL(`../web/app/server/${file}`, import.meta.url), 'utf8'), /static(?:Frame)?Image/, file)
})
