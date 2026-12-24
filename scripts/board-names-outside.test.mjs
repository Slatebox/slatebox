// What a board says of a student goes wherever the slate goes: the name is part of the board as it is stored. A student
// moves a card anyway and sets a rule on a class board; then people outside the class reach that board, each by a door of
// their own. None of them may learn the name of an account a school made.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/board-names-outside.test.mjs
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { samplePipeline } from 'slateboxjs/workshops/rules'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { snapshotWorkshop } = await import('../web/app/server/library/snapshot.mjs')
const { storedSlateLayout } = await import('../web/app/imports/api/common/slate-layout.mjs')
const { Meteor, db } = meteor
const SCOPES = ['slates:read', 'slates:write']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => id === 'slates.copy'), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: SCOPES,
}))
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const teacher = { kind: 'person', userId: 'teacher', tokenId: null, scopes: [] }
const SHARE = 'classBoard1'
const stored = async () => db.slates.findOne({ shareId: SHARE })

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Class' }, { _id: 'B', name: 'Elsewhere' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('teacher', 'A', { isOrgOwner: true }), member('eve', 'B'),
    { _id: 'student', username: 'class-jw3dthzwhsqx', orgId: 'A', isAnonymous: false, teams: [{ orgId: 'A', role: 'student' }], classroom: { student: true, ageBand: 'under13' }, profile: { firstName: 'Mia', lastName: 'Lopez' } }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'teacher', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'teacher', orgId: 'A', name: 'Class 4b' })
  await db.slates.insertOne({ _id: 'class', shareId: SHARE, userId: 'student', orgId: 'A', projectId: 'drive', sharingRevision: 1, revision: 1, lastSaved: 1, nodes: [], options: { id: 'class', name: 'Board', isPrivate: true },
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(samplePipeline()) } } })
  await meteor.call('creativeSlates.play', as('student'), SHARE, [{ cardId: 'northwind', laneId: 'proposal', override: true }])
  await meteor.call('creativeSlates.play', as('student'), SHARE, [{ edits: [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: 'lead' }, max: 9 } }] }])
  // the board is the teacher's to share now, as a class's slates are
  await db.slates.updateOne({ _id: 'class' }, { $set: { userId: 'teacher' } })
})
const open = (options) => db.slates.updateOne({ _id: 'class' }, { $set: Object.fromEntries(Object.entries(options).map(([key, value]) => [`options.${key}`, value])) })

const DOORS = {
  'a public link, with no account': async () => {
    await open({ isPublic: true, isPrivate: false })
    return meteor.call('slates.open', as(null), { shareId: SHARE })
  },
  'the project\'s link for viewing': async () => {
    await projectsCore.share(teacher, 'drive', { link: 'viewer' })
    const projectKey = (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' })).accessKey
    return meteor.call('slates.open', as('eve'), { shareId: SHARE, projectKey })
  },
  'a copy somebody else made of a public slate': async () => {
    await open({ isPublic: true, isPrivate: false })
    const { shareId } = await meteor.call('slates.copy', as('eve'), { shareId: SHARE })
    return db.slates.findOne({ shareId })
  },
  'a published talk': async () => {
    await db.slatePresentations.insertOne({ _id: 'd1', slateShareId: SHARE, userId: 'teacher', orgId: 'A', version: 1, updated: 10, timestamp: 10, presentationData: storedSlateLayout(await stored()), viewpoints: [{ nodeIds: ['a'], narrative: '' }], isPublished: true, isPublic: true })
    return meteor.call('presentations.forPlayer', as(null), { slateShareId: SHARE, asPublished: true })
  },
  'an export or an agent\'s read of a public slate': async () => {
    await open({ isPublic: true, isPrivate: false })
    return registry.run({ kind: 'agent', userId: 'eve', tokenId: 'token', scopes: SCOPES }, 'slates.get', { shareId: SHARE, include: 'full' })
  },
  'a library version': async () => snapshotWorkshop((await stored()).creative.model.workshop),
}
for (const [door, answer] of Object.entries(DOORS)) {
  test(`outside the class, no student's name: ${door}`, async () => {
    const said = JSON.stringify(await answer())
    assert.match(said, /Northwind/, 'the board did come through this door')
    assert.doesNotMatch(said, /Mia|Lopez|class-jw3/)
  })
}

test('who it was stays with the class: the slate\'s own record of the move names the account', async () => {
  const rows = await db.slateEvents.find({ slateId: 'class' }).toArray()
  assert.ok(rows.some((row) => row.moves?.some((move) => move.card === 'northwind' && move.by === 'student')))
})
