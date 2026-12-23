// Someone who opened a project's link once, at a slate's vote, timer, private round and workshop room, with no key in what
// they send: a view link shows them, a comment link also votes and adds ideas, an edit link also starts, reveals and moves.
// Asking the Slatebox agent stays with people who have a right of their own, and a token gets nothing by the link.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-facilitation.test.mjs
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/workshop-rooms.js')
await import('../web/app/server/voting/meteor.js')
await import('../web/app/server/ideas/meteor.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { principalFromUser } = await import('../web/app/server/actions/principal.mjs')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Meteor, db } = meteor
const SCOPES = ['slates:read', 'slates:write', 'slates:delete']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => /^(votes|ideas|timer)\./.test(id)), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: SCOPES,
}))
after(() => regularPass.stop())

const ROOM = 'abcdef0123'
const WORKSHOP = { version: 1, title: 'Kickoff', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'todo' }] }
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
async function link(role, more = {}) {
  await projectsCore.share(owner, 'drive', { link: role, ...more })
  return (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
}
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const open = (userId, projectKey) => meteor.call('slates.open', as(userId), { shareId: ROOM, projectKey })
/** What a call answered: 'ok', or the code it was refused with. */
const does = async (userId, id, input = {}) => { try { await meteor.call(id, as(userId), { shareId: ROOM, ...input }) } catch (error) { return error.error } return 'ok' }
const moves = async (userId, revision = 0) => { try { await meteor.call('workshops.move', as(userId), ROOM, revision, 'no-such-card', 'no-such-lane') } catch (error) { return error.error } return 'ok' }
const shows = async (userId, name) => {
  const sub = await meteor.subscribe(name, as(userId), ROOM)
  const docs = [...sub.docs]
  sub.stop()
  return docs.length ? (docs[0].fields ?? docs[0]) : null
}

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('eve', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
  await db.slates.insertOne({ _id: 's1', shareId: ROOM, userId: 'owner', orgId: 'A', projectId: 'drive', sharingRevision: 1, nodes: [note('n1'), note('n2')], options: { id: 's1', name: 'Plan', isPrivate: true } })
  await db.workshopRooms.insertOne({ _id: ROOM, slateId: 's1', ownerId: 'owner', model: validateWorkshop(WORKSHOP), revision: 0 })
  assert.equal(await does('owner', 'votes.start'), 'ok')
  assert.equal(await does('owner', 'ideas.start', { prompt: 'What went well?' }), 'ok')
})

// what each role gets: seeing, a dot and an idea, the shared timer, a move in the room
const RIGHTS = {
  none: { sees: false, adds: false, runs: false },
  viewer: { sees: true, adds: false, runs: false },
  commenter: { sees: true, adds: true, runs: false },
  editor: { sees: true, adds: true, runs: true },
}
async function check(userId, role) {
  const { sees, adds, runs } = RIGHTS[role]
  const said = `${userId}, ${role}`
  const refused = (code) => (sees ? code : 'not_found')
  const [vote, round, room] = [await shows(userId, 'votes.forSlate'), await shows(userId, 'ideas.forSlate'), await shows(userId, 'workshops.room')]
  assert.deepEqual([Boolean(vote), Boolean(round), Boolean(room)], [sees, sees, sees], said)
  if (sees) assert.deepEqual([vote.canVote, vote.canRun, round.canWrite, round.canRun, room.canEdit, room.owner, room.team], [adds, runs, adds, runs, runs, false, false], said)
  assert.equal(await does(userId, 'votes.get'), sees ? 'ok' : 'not_found', said)
  assert.equal(await does(userId, 'ideas.get'), sees ? 'ok' : 'not_found', said)
  assert.equal(await does(userId, 'votes.cast', { noteId: 'n1' }), adds ? 'ok' : refused('vote_role_required'), said)
  assert.equal(await does(userId, 'ideas.add', { text: `from ${userId}` }), adds ? 'ok' : refused('idea_role_required'), said)
  assert.equal(await does(userId, 'timer.set', { action: 'start', seconds: 60 }), runs ? 'ok' : refused('edit_role_required'), said)
  // a move of a card that isn't there: refused for the card once the person may move, for the person before that
  assert.equal(await moves(userId), runs ? 'invalid-move' : 'unavailable', said)
}

for (const role of ['viewer', 'commenter', 'editor']) {
  test(`a ${role} link: the vote, the private round and the workshop room by the link's role`, async () => {
    const key = await link(role)
    for (const who of ['eve', 'gus']) {
      await check(who, 'none')
      await open(who, key)
      await check(who, role)
    }
  })
}

test('the link lowered, made new and switched off: each follows', async () => {
  await open('eve', await link('editor'))
  await link('viewer')
  await check('eve', 'viewer')
  await link('commenter', { rotate: true })
  await check('eve', 'none')
  await open('eve', await link('commenter'))
  await check('eve', 'commenter')
  await link('none')
  await check('eve', 'none')
})

test('starting, revealing and clearing with an edit link; what asks the Slatebox agent stays closed', async () => {
  await open('eve', await link('editor'))
  await does('eve', 'votes.cast', { noteId: 'n1' })
  await does('eve', 'ideas.add', { text: 'an idea' })
  for (const id of ['votes.reveal', 'ideas.reveal']) assert.equal(await does('eve', id), 'ok', id)
  for (const id of ['votes.summarize', 'ideas.cluster']) assert.equal(await does('eve', id), 'own_right_required', id)
  // and the page is told, so its buttons aren't there; whoever has the right themselves is told nothing new
  for (const name of ['votes.forSlate', 'ideas.forSlate']) assert.deepEqual([(await shows('eve', name)).canAsk, 'canAsk' in (await shows('owner', name))], [false, false], name)
  for (const id of ['votes.clear', 'ideas.clear']) assert.equal(await does('eve', id), 'ok', id)
  assert.equal(await does('eve', 'votes.start'), 'ok')
})

test('work without the page (the agent in the chat, a server job) gets the own right only', async () => {
  await open('eve', await link('editor'))
  const eve = principalFromUser(await Meteor.users.findOneAsync('eve'), SCOPES)
  for (const [id, input] of [['votes.get', {}], ['votes.cast', { noteId: 'n1' }], ['timer.set', { action: 'start', seconds: 60 }], ['ideas.get', {}], ['ideas.add', { text: 'x' }]])
    await assert.rejects(registry.run(eve, id, { shareId: ROOM, ...input }), (error) => error.code === 'not_found', id)
  // and nobody says so in the input
  await assert.rejects(registry.run(eve, 'votes.get', { shareId: ROOM, inPage: true }), (error) => error.code === 'invalid_request')
})
