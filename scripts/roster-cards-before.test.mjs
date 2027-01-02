// Sign-in cards printed before a class came to its teacher now (server/roster/service.mjs cardFromBefore): the teacher
// sees how many are still out, and replaces just those in one print. Until then the old cards work, so nobody is
// locked out mid-lesson; once the whole print of the new ones is back (cardsPrinted), the old ones stop.
import assert from 'node:assert/strict'
import test from 'node:test'
import { cardsBeforeNote } from '../web/app/imports/ui/classes/school-signin.mjs'
import { feedWorld, rosterOf } from './fixtures/roster/school.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }
const opens = (w, card) => w.service.signInWithCard(parse(card.link)).then((out) => Boolean(out?.userId), () => false)

/** Jordan (t1) off the roster; Biology named to Sam (t9), who has never signed in: it waits where it is, Jordan's no more. */
function newTeacher() {
  const roster = rosterOf({ users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' })
  roster.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
  roster.enrollments.push({ externalId: 'e-t9', classId: 'k-bio-3', userId: 't9', role: 'teacher', primary: true, status: 'active' })
  return roster
}
const bio = (w) => w.stores.classes.findOne({ externalId: 'k-bio-3' })
const before = async (w, userId) => (await w.service.listClasses(as(userId))).classes.find((c) => c.classId === w.bioId)?.cardsBefore

async function world() {
  const w = await feedWorld()
  const row = await bio(w)
  w.bioId = row._id
  w.jordan = row.teacherUserId
  /** Jordan leaves; Sam signs in and links: Biology is his at the next sync. → Sam's id */
  w.samTakes = async () => {
    await w.leave(newTeacher())
    await w.stores.users.insertOne({ _id: 'sam', profile: { firstName: 'Sam', lastName: 'Ortiz' }, emails: [{ address: 't9@mvsd.example', verified: true }] })
    await w.stores.identities.updateOne({ externalId: 't9' }, { $set: { userId: 'sam', linkedAt: new Date(w.at()) } })
    await w.sync(newTeacher())
    assert.equal((await bio(w)).teacherUserId, 'sam')
    return 'sam'
  }
  return w
}

test('cards printed before a class moved: its new teacher sees how many, the old ones work until replaced, then stop', async () => {
  const w = await world()
  assert.equal(await before(w, w.jordan), 0, 'nothing before: the class never moved')
  const old = (await w.service.cards(as(w.jordan), w.bioId)).cards
  assert.ok(old.length >= 2)
  await w.leave(newTeacher())
  // while it waits: it stays where it is, the cards working, and the teacher who left has no door to it
  assert.equal((await bio(w)).teacherUserId, w.jordan)
  for (const card of old) assert.equal(await opens(w, card), true)
  await assert.rejects(w.service.cards(as(w.jordan), w.bioId), { code: 'not_found' })
  const sam = await w.samTakes()
  assert.equal(await before(w, sam), old.length)
  // still working: no student is locked out by the move
  for (const card of old) assert.equal(await opens(w, card), true)
  // one print replaces exactly those
  const fresh = (await w.service.cards(as(sam), w.bioId, { before: true })).cards
  assert.deepEqual(fresh.map((c) => c.studentId).sort(), old.map((c) => c.studentId).sort())
  assert.deepEqual(w.audit.filter((e) => e.action === 'class.cardsPrinted').at(-1).details, { count: old.length, mode: 'replaced' }, 'the activity log says these replace earlier ones')
  // a print that stopped half way replaces nothing: old and new both work, and the offer stays
  for (const card of old) assert.equal(await opens(w, card), true, 'the old card works until the print is back')
  for (const card of fresh) assert.equal(await opens(w, card), true)
  assert.equal(await before(w, sam), old.length)
  await w.service.cardsPrinted(as(sam), w.bioId, { studentIds: fresh.map((c) => c.studentId) })
  for (const card of old) assert.equal(await opens(w, card), false, 'the old card stops once its new one is printed')
  for (const card of fresh) assert.equal(await opens(w, card), true)
  assert.equal(await before(w, sam), 0)
  // printing again with before: nothing left to replace
  assert.deepEqual((await w.service.cards(as(sam), w.bioId, { before: true })).cards, [])
})

test('only cards from before the move count: ones the new teacher printed after it do not', async () => {
  const w = await world()
  const [first] = (await w.service.cards(as(w.jordan), w.bioId)).cards
  const sam = await w.samTakes()
  const all = (await w.service.cards(as(sam), w.bioId)).cards
  await w.service.cardsPrinted(as(sam), w.bioId, { studentIds: all.map((c) => c.studentId) })
  const mine = all.find((c) => c.studentId !== first.studentId)
  // Sam printed every card again: none from before is left
  assert.equal(await before(w, sam), 0)
  assert.equal(await opens(w, mine), true)
  assert.equal(await opens(w, first), false)
})

test('a card printed before cards said who printed it counts by its date', async () => {
  const w = await world()
  const old = (await w.service.cards(as(w.jordan), w.bioId)).cards
  await w.stores.identities.updateMany({ cardHash: { $exists: true } }, { $unset: { cardBy: '' } })
  w.tick(60_000)
  const sam = await w.samTakes()
  assert.equal(await before(w, sam), old.length)
})

test('only its teacher is told, and only a class that moved', async () => {
  const w = await world()
  await w.service.cards(as(w.jordan), w.bioId)
  const sam = await w.samTakes()
  const co = (await w.stores.identities.findOne({ externalId: 'a1' })).userId
  const seen = (await w.service.listClasses(as(co))).classes.find((c) => c.classId === w.bioId)
  assert.ok(seen, 'the co-teacher still has the class')
  assert.equal(seen.cardsBefore, undefined, 'a co-teacher is not asked to reprint')
  assert.ok((await before(w, sam)) > 0)
  assert.equal(cardsBeforeNote(1), '1 sign-in card for this class was printed before it came to you. It still works. Print a new one to replace it. The old card stops when you say the new one printed, and anyone signed in with it is signed out. A student uses this one card for all their classes from your school\'s roster.')
  assert.match(cardsBeforeNote(4), /^4 sign-in cards for this class were printed before it came to you\. They still work\./)
})
