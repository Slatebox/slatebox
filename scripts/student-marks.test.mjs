// A student's account deleted: what they touched of others' says so first, with no name (roster/student-marks.mjs), on
// every path that deletes one, and the class deletion's "touched" check reads it (roster/held-slates.mjs madeAlone). An
// editor, commenter or named person whose account is gone counts as a student: unknown is touched.
// Run: node --test scripts/student-marks.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { memoryCollection } from './sharing-test-stores.mjs'
import { createStudentMarks, STUDENT_TOUCHED } from '../web/app/server/roster/student-marks.mjs'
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
  assert.match(member, /teams: 1, classroom: 1 \} \}\)\n    const keepsAccount/)
  const teams = read('methods/organizations.js')
  const marks = [...teams.matchAll(/if \(isStudentAccount\(user\)\) await markTouchedBy\(user\._id\)/g)].map((m) => m.index)
  const deletes = [...teams.matchAll(/await deleteSlatesForGood\(/g)].map((m) => m.index)
  assert.equal(marks.length, 2, 'both team deletions')
  assert.ok(marks[0] < deletes[0] && marks[1] < deletes[1] && marks[1] > deletes[0])
})

test('the mark is in no answer: every read through the slates collection leaves it out, and the team export too', () => {
  assert.deepEqual(slateReadOptions(undefined), { fields: { [STUDENT_TOUCHED]: 0, heldOwnerId: 0, held: 0 } })
  assert.deepEqual(slateReadOptions({ fields: { name: 1 } }), { fields: { name: 1 } })
  const models = readFileSync(new URL('../web/app/imports/api/common/models.js', import.meta.url), 'utf8')
  assert.match(models, /Slates\[name\] = \(\.\.\.args\) => readSlates\(selectorOf\(args\), slateReadOptions\(args\[1\]\)\)/)
  // the selector as it came: undefined finds nothing, as with Meteor's own
  assert.match(models, /const selectorOf = \(args\) => \(args\.length \? args\[0\] : \{\}\)/)
  assert.match(read('team-export/export-core.mjs'), /db\.slates\.findOne\(\{ _id: id \}, \{ projection: SLATE_HIDDEN \}\)\n\s*if \(!slate\) continue\n\s*const doc = scrubSecrets\(slate\)/)
})
