// A student's class never says "Added by you" — they did not add it. A hand-made class (classes.create, class
// source 'manual') shows "Added by <teacher>" to the student, or nothing when the teacher has no shown name; the
// real roster sources (Clever, ClassLink, SIS) keep their labels. The teacher who made it still sees "Added by you".
// (card "small four", item 4, 2026-12-24)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRosterService } from '../web/app/server/roster/service.mjs'
import { readClassLink } from '../web/app/imports/ui/classes/school-signin.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const l = readClassLink(new URL(link).pathname, new URL(link).hash); return { cardId: l.cardId, secret: l.secret } }

function rosterWorld() {
  let ids = 0
  const stores = Object.fromEntries(['users', 'organizations', 'permissions', 'projects', 'projectAccess', 'slates', 'connections', 'identities', 'classes', 'runs'].map((name) => [name, memoryCollection()]))
  const io = {
    newId: () => `id${(ids += 1)}`, now: () => Date.UTC(2026, 11, 21), audit: async () => {}, adminClaim: 'admin-claim', codeKey: 'test-code-key',
    origin: () => 'https://app.slatebox.test', endSessions: async () => {}, endNamedAccess: async () => {}, membershipStarting: async () => {},
    seal: (_owner, text) => ({ sealed: text }), open: (_owner, cipher) => cipher.sealed, readers: {}, isServerAdmin: async () => false,
    readPhoto: async () => ({ people: [] }), deleteProject: async () => {}, copySlate: async () => {}, deleteAccount: async () => {},
    async createAccount({ first, last, classroom }) {
      const _id = `acct${(ids += 1)}`
      await stores.users.insertOne({ _id, profile: { firstName: first, lastName: last }, emails: [], ...(classroom && { classroom }), createdByRoster: true })
      return _id
    },
  }
  return { stores, service: createRosterService({ stores, io }) }
}

async function handMadeClassWithCards(w, teacher) {
  const made = await w.service.createClass(as(teacher), { name: 'Art', namesText: 'Ann Bee\nBo Cole', ages: 'under13', attest: true })
  const cards = (await w.service.cards(as(teacher), made.classId)).cards
  assert.ok(cards.length >= 1, 'the hand-made class printed sign-in cards')
  return { made, cards }
}

test('the teacher who made a class still sees "Added by you"', async () => {
  const w = rosterWorld()
  await w.stores.users.insertOne({ _id: 'teacher', profile: { firstName: 'Ada', lastName: 'Lovelace' }, emails: [{ address: 'ada@example.test', verified: true }] })
  const { made } = await handMadeClassWithCards(w, 'teacher')
  const teacherClass = (await w.service.listClasses(as('teacher'))).classes.find((c) => c.classId === made.classId)
  assert.equal(teacherClass.sourceLabel, 'Added by you', 'the teacher sees "Added by you" on their own hand-made class')
})

test('a student\'s hand-made class shows "Added by <teacher>", never "Added by you"', async () => {
  const w = rosterWorld()
  await w.stores.users.insertOne({ _id: 'teacher', profile: { firstName: 'Ada', lastName: 'Lovelace' }, emails: [{ address: 'ada@example.test', verified: true }] })
  const { made, cards } = await handMadeClassWithCards(w, 'teacher')
  const { userId: student } = await w.service.signInWithCard(parse(cards[0].link))
  assert.ok(student, 'the card signed a student in')
  const studentClass = (await w.service.listClasses(as(student))).classes.find((c) => c.classId === made.classId)
  assert.ok(studentClass, 'the student is in the class')
  assert.notEqual(studentClass.sourceLabel, 'Added by you', 'a student must never see "Added by you"')
  assert.equal(studentClass.sourceLabel, 'Added by Ada Lovelace', 'the student sees the teacher who added them')
})

test('a student sees no label when the teacher has no shown name (still never "Added by you")', async () => {
  const w = rosterWorld()
  await w.stores.users.insertOne({ _id: 'teacher', profile: {}, emails: [] }) // a teacher with no name at all
  const { made, cards } = await handMadeClassWithCards(w, 'teacher')
  const { userId: student } = await w.service.signInWithCard(parse(cards[0].link))
  const studentClass = (await w.service.listClasses(as(student))).classes.find((c) => c.classId === made.classId)
  assert.ok(studentClass, 'the student is in the class')
  assert.equal('sourceLabel' in studentClass, false, 'the answer\'s shape knows a label as words, or none')
  assert.ok(!studentClass.sourceLabel, 'no teacher name => no label (the chip hides), and never "Added by you"')
})

test('a teacher the class went to reads who added it, never "Added by you"', async () => {
  const w = rosterWorld()
  await w.stores.users.insertOne({ _id: 'teacher', profile: { firstName: 'Ada', lastName: 'Lovelace' }, emails: [{ address: 'ada@example.test', verified: true }] })
  await w.stores.users.insertOne({ _id: 'next', profile: { firstName: 'Bea', lastName: 'Ruiz' }, emails: [{ address: 'bea@example.test', verified: true }] })
  const { made } = await handMadeClassWithCards(w, 'teacher')
  await w.stores.classes.updateOne({ _id: made.classId }, { $set: { teacherUserId: 'next' } })
  const label = async () => (await w.service.listClasses(as('next'))).classes.find((c) => c.classId === made.classId).sourceLabel
  assert.equal(await label(), 'Added by Ada Lovelace')
  await w.stores.users.updateOne({ _id: 'teacher' }, { $set: { profile: {}, emails: [] } })
  assert.equal(await label(), undefined, 'a teacher with no name: no label')
})
