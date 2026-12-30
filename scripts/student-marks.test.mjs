// A student's account deleted: what they touched of others' says so first, with no name (roster/student-marks.mjs), on
// every path that deletes one, and the class deletion's "touched" check reads it (roster/held-slates.mjs madeAlone). An
// editor, commenter or named person whose account is gone counts as a student: unknown is touched.
// Run: node --test scripts/student-marks.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { memoryCollection } from './sharing-test-stores.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'
import { BY_STUDENT, createStudentMarks, STUDENT_TOUCHED } from '../web/app/server/roster/student-marks.mjs'
import { createHeldSlates } from '../web/app/server/roster/held-slates.mjs'
import { slateReadOptions } from '../web/app/imports/api/common/presentation-private.mjs'

const read = (rel) => readFileSync(new URL(`../web/app/server/${rel}`, import.meta.url), 'utf8')

function world() {
  const slates = memoryCollection([
    { _id: 'edited', userId: 'jordan', revision: 2 }, { _id: 'commented', userId: 'jordan', revision: 0 },
    { _id: 'named', userId: 'jordan', revision: 0 }, { _id: 'alone', userId: 'jordan', revision: 1 }, { _id: 'noah-own', userId: 'noah', revision: 1 },
  ])
  const slateTrash = memoryCollection([{ _id: 'trashed', userId: 'jordan', slate: { _id: 'trashed', userId: 'jordan', revision: 0 } }])
  const events = memoryCollection([
    { _id: 'edited:1', slateId: 'edited', actor: { userId: 'noah' } }, { _id: 'edited:2', slateId: 'edited', actor: { userId: 'jordan' } },
    { _id: 'alone:1', slateId: 'alone', actor: { userId: 'jordan' } }, { _id: 'noah-own:1', slateId: 'noah-own', actor: { userId: 'noah' } },
  ])
  const comments = memoryCollection([{ _id: 'c1', slateId: 'commented', createdByUserId: 'noah', createdByUserName: 'Noah' }, { _id: 'c2', slateId: 'trashed', createdByUserId: 'noah' }])
  const slateAccess = memoryCollection([{ _id: 'a1', slateId: 'named', userId: 'noah', type: 'private' }])
  const users = memoryCollection([{ _id: 'jordan' }, { _id: 'noah', classroom: { student: true } }])
  return { slates, slateTrash, events, comments, slateAccess, users }
}

test('every slate of someone else\'s the student edited, commented on or was named on is marked, in the trash too, with no name', async () => {
  const w = world()
  const marked = await createStudentMarks(w)('noah')
  assert.equal(marked, 4)
  for (const id of ['edited', 'commented', 'named']) assert.equal((await w.slates.findOne({ _id: id }))[STUDENT_TOUCHED], true, id)
  assert.equal((await w.slateTrash.findOne({ _id: 'trashed' })).slate[STUDENT_TOUCHED], true)
  assert.equal((await w.slates.findOne({ _id: 'alone' }))[STUDENT_TOUCHED], undefined)
  assert.equal((await w.slates.findOne({ _id: 'noah-own' }))[STUDENT_TOUCHED], undefined, 'their own go with them')
  assert.ok(!JSON.stringify(await w.slates.findOne({ _id: 'named' })).includes('"noah'), 'the mark holds no name or id')
  assert.equal(await createStudentMarks(w)('noah'), 0, 'marked again: nothing more')
})

test('every version they signed off is marked as a student\'s, whoever\'s slate it was, before anything goes; the others\' are not', async () => {
  const attestations = memoryCollection([
    { _id: 'own', slateId: 'noah-own', reviewer: { userId: 'noah', name: 'Noah Pupil' } },
    // signed without a save, a comment or a name on it: nothing else says that a student was here
    { _id: 'only-signed', slateId: 'quiet', reviewer: { userId: 'noah', name: 'Noah Pupil' } },
    { _id: 'jordans', slateId: 'edited', reviewer: { userId: 'jordan', name: 'Jordan Teacher' }, changedBy: [{ userId: 'noah', name: 'Noah Pupil' }] },
  ])
  await createStudentMarks({ slates: memoryCollection([]), attestations })(['noah', 'mia'])
  const marked = (await attestations.find({}).toArray()).filter((one) => one[BY_STUDENT] === true).map((one) => one._id)
  assert.deepEqual(marked.sort(), ['only-signed', 'own'])
  // a failure stops the deletion: the caller never gets past it
  await assert.rejects(createStudentMarks({ slates: memoryCollection([]), attestations: { updateMany: async () => { throw new Error('database away') } } })('noah'), /database away/)
  // the app hands it the real records, found by an index
  assert.match(read('roster/student-marks-meteor.js'), /attestations: raw\('slateAttestations'\)/)
  assert.match(read('attestations/meteor.js'), /new Mongo\.Collection\('slateAttestations'\)/)
  assert.ok(ALL_INDEXES.map(toSpec).some((spec) => spec.collection === 'slateAttestations' && Object.keys(spec.key)[0] === 'reviewer.userId'))
})

test('a marked slate is touched; so is one whose editor, commenter or named person has no account any more', async () => {
  const w = world()
  // the account goes, with its names (as roster/student-removal.mjs does), after the mark
  await createStudentMarks(w)('noah')
  await w.slateAccess.deleteMany({ userId: 'noah' })
  await w.users.deleteOne({ _id: 'noah' })
  const tree = memoryCollection([{ _id: 'p' }])
  for (const id of ['edited', 'commented', 'named', 'alone']) await w.slates.updateOne({ _id: id }, { $set: { projectId: 'p', heldOwnerId: 'jordan' } })
  const marks = createHeldSlates({ ...w, projects: tree })
  await marks.markTouched('p')
  for (const id of ['edited', 'commented', 'named']) assert.equal((await w.slates.findOne({ _id: id })).held?.touched, true, `${id} counts as touched`)
  assert.notEqual((await w.slates.findOne({ _id: 'alone' })).held?.touched, true, 'alone stays untouched')
})

test('a change a student\'s page sent as a teammate\'s counts as the student\'s, and never as the owner\'s own work', async () => {
  const w = world()
  await w.slates.insertOne({ _id: 'passed', userId: 'jordan', revision: 1 })
  await w.events.insertOne({ _id: 'passed:1', slateId: 'passed', actor: { kind: 'person', userId: 'noah', passedOn: true } })
  await createStudentMarks(w)('noah')
  assert.equal((await w.slates.findOne({ _id: 'passed' }))[STUDENT_TOUCHED], true)
  const own = world()
  await own.events.updateOne({ _id: 'alone:1' }, { $set: { actor: { kind: 'person', userId: 'jordan', passedOn: true } } })
  await own.slates.updateOne({ _id: 'alone' }, { $set: { projectId: 'p', heldOwnerId: 'jordan' } })
  await createHeldSlates({ ...own, projects: memoryCollection([{ _id: 'p' }]) }).markTouched('p')
  assert.equal((await own.slates.findOne({ _id: 'alone' })).held?.touched, true, 'whose it was nobody knows')
})

test('without the mark, a deleted editor\'s or commenter\'s account counts as a student\'s', async () => {
  const w = world()
  await w.users.deleteOne({ _id: 'noah' })
  for (const id of ['edited', 'commented', 'alone']) await w.slates.updateOne({ _id: id }, { $set: { projectId: 'p', heldOwnerId: 'jordan' } })
  await createHeldSlates({ ...w, projects: memoryCollection([{ _id: 'p' }]) }).markTouched('p')
  assert.equal((await w.slates.findOne({ _id: 'edited' })).held?.touched, true)
  assert.equal((await w.slates.findOne({ _id: 'commented' })).held?.touched, true)
  assert.notEqual((await w.slates.findOne({ _id: 'alone' })).held?.touched, true)
})

test('every path that deletes an account marks first, before anything of the student goes', () => {
  const removal = read('roster/student-removal.mjs')
  assert.ok(removal.indexOf('await markTouchedBy(userId)') < removal.indexOf('await removeIntegrationsOfAccount(userId)'))
  assert.match(read('roster/meteor.js'), /createStudentRemoval\(\{\s*markTouchedBy,/)
  const users = read('methods/users.js')
  assert.ok(users.indexOf('if (isStudentAccount(user)) await markTouchedBy(user._id)') < users.indexOf('await releaseHeldSlates(user._id)\n  const owner'))
  assert.ok(users.indexOf('if (isStudentAccount(user)) await markTouchedBy(user._id)') < users.indexOf('await deleteSlatesForGood(owner)'))
  const member = read('methods/team-member-slates.js')
  assert.ok(member.indexOf('if (isStudentAccount(removed)) await markTouchedBy(memberId)') < member.indexOf('await namedAccess.forgetLeft(memberId, orgId)'))
  // the read the account rule acts on carries classroom (a student account)
  assert.match(member, /const ACCOUNT_FIELDS = \{[^}]*classroom: 1[^}]*\}/)
  assert.match(member, /\{ fields: \{ profile: 1, createdAt: 1, \.\.\.ACCOUNT_FIELDS \} \}\)\n    const why = await goesBecause\(removed, orgId\)/)
  const teams = read('methods/organizations.js')
  const marks = [...teams.matchAll(/if \(isStudentAccount\(user\)\) await markTouchedBy\(user\._id\)/g)].map((m) => m.index)
  const deletes = [...teams.matchAll(/await deleteSlatesForGood\(/g)].map((m) => m.index)
  // one team deletion: it keeps the account (2026-12-24), and marks before the owner's slates in it go
  assert.equal(marks.length, 1, 'the team deletion')
  assert.equal(deletes.length, 1)
  assert.ok(marks[0] < deletes[0])
})

test('the mark is in no answer: every read through the slates collection leaves it out, and the team export too', () => {
  assert.deepEqual(slateReadOptions(undefined), { fields: { [STUDENT_TOUCHED]: 0, classCopy: 0, classCopyFrom: 0, heldOwnerId: 0, held: 0, wentWithClass: 0, kindMark: 0, emptySaves: 0 } })
  assert.deepEqual(slateReadOptions({ fields: { name: 1 } }), { fields: { name: 1 } })
  const models = readFileSync(new URL('../web/app/imports/api/common/models.js', import.meta.url), 'utf8')
  assert.match(models, /Slates\[name\] = \(\.\.\.args\) => readSlates\(selectorOf\(args\), slateReadOptions\(args\[1\]\)\)/)
  // the selector as it came: undefined finds nothing, as with Meteor's own
  assert.match(models, /const selectorOf = \(args\) => \(args\.length \? args\[0\] : \{\}\)/)
  assert.match(read('team-export/export-core.mjs'), /db\.slates\.findOne\(\{ _id: id \}, \{ projection: SLATE_HIDDEN \}\)\n\s*if \(!slate\) continue\n\s*const doc = scrubSecrets\(withPageTouches\(slate\)\)/)
})
