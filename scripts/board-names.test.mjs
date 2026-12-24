// The name a board keeps of who did what (mover-name.mjs): "Moved anyway by Sam", a rule's audit line. Our accounts keep
// a first and a last name. An account a school made is "a student": neither its name nor its made-up username ("class-…")
// is on a board, which may leave the class (board-names-outside.test.mjs).
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { samplePipeline } from 'slateboxjs/workshops/rules'
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import { moverName } from '../web/app/imports/api/common/mover-name.mjs'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
await import('../web/app/server/methods/creative-slates.js')
const { forgetNameShown } = await import('../web/app/server/roster/board-names-meteor.js')
const { db } = meteor

const PEOPLE = {
  // [the account, the name a board gives it]
  member: [{ emails: [{ address: 'sam@example.com' }], profile: { firstName: 'Sam', lastName: 'Lee' } }, 'Sam'],
  student: [{ username: 'class-jw3dthzwhsqx', classroom: { student: true, ageBand: 'under13' }, profile: { firstName: 'Mia', lastName: 'Lopez' } }, 'a student'],
  studentNoName: [{ username: 'class-jw3dthzwhsqa', classroom: { student: true }, profile: { firstName: '', lastName: 'Lopez' } }, 'a student'],
  staffNoAddress: [{ username: 'class-jw3dthzwhsqb', profile: { firstName: '', lastName: '' } }, 'someone'],
  guest: [{ isAnonymous: true, username: 'anon-1f2e', profile: { firstName: 'Guest' } }, 'a guest'],
  older: [{ username: 'sam.old', profile: { name: 'Olive Owner' } }, 'Olive'],
  username: [{ username: 'ana' }, 'ana'],
  addressAsUsername: [{ username: 'ana@example.com', emails: [{ address: 'ana@example.com' }] }, 'someone'],
  addressOnly: [{ emails: [{ address: 'ben@example.com' }], profile: {} }, 'someone'],
  lastOnly: [{ profile: { lastName: 'Li' } }, 'Li'],
}

test('a name on a board, for every kind of account', () => {
  for (const [kind, [account, name]] of Object.entries(PEOPLE)) assert.equal(moverName(account, 'name'), name, kind)
  // the page, and a server that could not find out, say no first name
  assert.deepEqual(Object.fromEntries(Object.entries(PEOPLE).map(([kind, [account]]) => [kind, moverName(account)])), { ...Object.fromEntries(Object.entries(PEOPLE).map(([kind, [, name]]) => [kind, name])), member: 'someone', older: 'sam.old', lastOnly: 'someone' })
  assert.equal(moverName(null), 'a guest', 'nobody signed in')
  // one line, at most 80 letters, no half letter: a board refuses a longer one
  assert.equal(moverName({ profile: { firstName: ' Mary\n Jane ' } }, 'name'), 'Mary Jane')
  assert.ok(moverName({ profile: { firstName: '😀'.repeat(300) } }, 'name').length <= 80)
  assert.ok(moverName({ profile: { firstName: '😀'.repeat(300) } }, 'name').isWellFormed())
  for (const odd of [7, {}, ['x'], '']) assert.equal(moverName({ profile: { firstName: odd } }, 'name'), 'someone')
})

beforeEach(async () => {
  meteor.resetDb()
  for (const userId of Object.keys(PEOPLE)) forgetNameShown(userId)
  await db.users.insertMany(Object.entries(PEOPLE).map(([_id, [account]]) => structuredClone({ _id, ...account })))
})
const columns = { version: 1, title: 'Work', lanes: [{ id: 'todo', label: 'Todo' }, { id: 'done', label: 'Done' }], cards: [{ id: 'card-1', label: 'First', laneId: 'todo' }] }
const rule = { edits: [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: 'done' }, max: 1 } }] }
const boardOf = async (userId, workshop) => {
  const id = `board${userId}${workshop.lanes.length}`
  await db.slates.insertOne({ _id: id, shareId: id, userId, orgId: null, lastSaved: 1, options: { name: 'Board', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(workshop) } } })
  return id
}
const stored = async (id) => (await db.slates.findOne({ _id: id })).creative.model.workshop

test('the server stamps the name the page shows: a card moved anyway, and a rule set on the canvas or kept from the chat', async () => {
  for (const [kind, [account, name]] of Object.entries(PEOPLE)) {
    const deals = await boardOf(kind, samplePipeline()), work = await boardOf(kind, columns), user = { userId: kind }
    await meteor.call('creativeSlates.play', user, deals, [{ cardId: 'northwind', laneId: 'proposal', override: true }])
    assert.equal((await stored(deals)).cards.find((card) => card.id === 'northwind').override.by, name, `${kind}: moved anyway`)
    await meteor.call('creativeSlates.play', user, work, [rule])
    const ruled = await stored(work)
    const said = ruled.behaviour.rules.at(-1)
    assert.deepEqual([said.set.by, said.set.via], [name, 'canvas'], `${kind}: a rule's line`)
    // a whole save (a proposal kept in the chat), as the page plays it with the name it knows itself
    const { workshop } = applyWorkshopEdits(ruled, [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: 'todo' }, max: 7 } }], { actor: { by: moverName(account), via: 'chat' } })
    await meteor.call('creativeSlates.save', user, work, 1, { version: 1, kind: 'workshop', workshop })
    const kept = (await stored(work)).behaviour.rules.at(-1)
    assert.deepEqual([kept.set.by, kept.max], [name, 7], `${kind}: a rule kept from the chat`)
    for (const id of [deals, work]) assert.doesNotMatch(JSON.stringify(await stored(id)), /class-jw3|Mia|Lopez|anon-1f2e|@example/, kind)
  }
})

test('what a board already says of an older move stays as it was written', async () => {
  const id = await boardOf('member', samplePipeline())
  await meteor.call('creativeSlates.play', { userId: 'member' }, id, [{ cardId: 'northwind', laneId: 'proposal', override: true }])
  const cards = (await stored(id)).cards.map((card) => (card.override ? { ...card, override: { ...card.override, by: 'class-jw3dthzwhsqx' } } : card))
  await db.slates.updateOne({ _id: id }, { $set: { 'creative.model.workshop.cards': cards } })
  await meteor.call('creativeSlates.play', { userId: 'member' }, id, [{ rename: { cardId: 'northwind', label: 'Northwind Ltd' } }])
  assert.equal((await stored(id)).cards.find((card) => card.id === 'northwind').override.by, 'class-jw3dthzwhsqx')
})
