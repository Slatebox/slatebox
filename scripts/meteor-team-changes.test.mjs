// When someone's place in a team or on a slate changes, what follows (server/teams, trash, comments, versions,
// presentations): the real server methods and browser write rules over the in-memory database (meteor-stubs.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/meteor-team-changes.test.mjs
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const rules = {}
meteor.Mongo.Collection.prototype.allow = function allow(set) { rules[this._name] = set }
const app = '../web/app/server'
const { teamsCore } = await import(`${app}/teams/store.js`)
const { trash } = await import(`${app}/trash/meteor.js`)
await import(`${app}/permissions.js`)
await import(`${app}/methods/messages.js`)
await import(`${app}/methods/slates.js`)
await import(`${app}/methods/organizations.js`)
await import(`${app}/publications.js`)
const { publishedDeckOf } = await import(`${app}/methods/presentations.js`)
const { canEditSlate } = await import(`${app}/common/slate-access.js`)

const { db } = meteor
const team = (orgId, more = {}) => ({ orgId, owner: false, via: 'invite', ...more })
const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, isOrgOwner: false, teams, profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }], ...more })
const call = (userId, name, ...args) => meteor.call(name, { userId }, ...args)
const asPerson = (userId) => ({ kind: 'person', userId })
const DECK = { viewpoints: [{ nodeIds: ['a'], narrative: 'First' }] }
const deck = (_id, userId, more = {}) => ({ _id, slateShareId: 'planShare', userId, orgId: 'A', author: userId, version: 1, updated: 10, timestamp: 10, ...DECK, ...more })
const grant = (role) => ({ _id: 'g1', slateId: 'plan', type: 'private', userId: 'lee', slateAccessPermissionId: role, accessKey: 'k1' })

test('slates.remove: slates are named by their ids, a list of strings', async () => {
  for (const opts of [undefined, null, {}, { slateIds: 'plan' }, { slateIds: { 0: 'plan' } }, { slateIds: [['plan']] }, { slateIds: ['plan', null] }, { slateIds: ['plan', { _id: 'plan' }] }])
    await assert.rejects(call('own', 'slates.remove', opts), (error) => error.error === 'invalid-argument')
  assert.ok(await db.slates.findOne({ _id: 'plan' }))
})

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    person('own', 'A', [team('A', { owner: true })], { isOrgOwner: true }),
    person('lee', 'A', [team('A'), team('B')]),
    person('pat', 'A', [team('A')]),
  ])
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.slates.insertMany([
    { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', nodes: [{ options: { id: 'a', text: 'First' } }], options: { name: 'Plan', isPrivate: true } },
    { _id: 'mine', shareId: 'mineShare', userId: 'lee', orgId: 'A', nodes: [], options: { name: 'Mine', isPrivate: true } },
  ])
  await db.slateAccess.insertOne(grant('EDIT'))
})
const loseAccess = () => db.slateAccess.deleteMany({ userId: 'lee' })

// ---------- the team as its people are sent it ----------

test('organizations.get answers with the team as its feed sends it', async () => {
  const kept = {
    planType: 'old', subscriptionId: 'sub_1', customerId: 'cus_1', invitationLease: { by: 'own' }, lastJoinAt: new Date(1),
    business: { status: 'active', seats: 5, customerId: 'cus_2', subscriptionId: 'sub_2', itemId: 'si_1', priceId: 'price_1' },
  }
  await db.organizations.updateOne({ _id: 'A' }, { $set: kept })
  for (const who of ['own', 'pat']) {
    const got = await call(who, 'organizations.get')
    assert.deepEqual(got, { _id: 'A', name: 'A', business: { status: 'active', seats: 5 } }, who)
    assert.deepEqual([got], (await meteor.subscribe('organizations', { userId: who })).docs, who)
  }
  await db.organizations.updateOne({ _id: 'A' }, { $set: { hidden: true } })
  assert.ok(!await call('own', 'organizations.get'))
  await db.users.insertOne(person('solo', undefined, []))
  assert.equal(await call('solo', 'organizations.get'), null)
})

// ---------- the trash ----------

// Restated with the trash's answers: whoever has no role on a slate hears what opening it says to them, that it is not there
// (slate-access.mjs). Of a team's slates that is everybody who is out of the team.
test('leaving a team hands its slates in your trash to the team\'s owner, with the days each has left', async () => {
  await db.slates.insertMany([
    { _id: 'inB', shareId: 'inB', userId: 'lee', orgId: 'B', nodes: [], options: { name: 'Other team' } },
    { _id: 'solo', shareId: 'solo', userId: 'lee', nodes: [], options: { name: 'No team' } },
  ])
  for (const _id of ['mine', 'inB', 'solo']) await trash.put({ _id }, { by: 'lee' })
  const before = await db.slateTrash.findOne({ _id: 'mine' })
  await teamsCore.leave('lee', 'A')
  const row = await db.slateTrash.findOne({ _id: 'mine' })
  assert.deepEqual([row.userId, row.slate.userId, row.slate.formerOwnerId], ['own', 'own', 'lee'])
  assert.equal(row.purgeAt.getTime(), before.purgeAt.getTime())
  assert.deepEqual((await trash.list(asPerson('own'))).slates.map((s) => [s.shareId, s.yours]), [['mineShare', true]])
  assert.deepEqual((await trash.list(asPerson('lee'))).slates.map((s) => s.shareId).sort(), ['inB', 'solo'])
  await assert.rejects(trash.restore(asPerson('lee'), 'mineShare'), { status: 404, code: 'not_found' })
  await trash.restore(asPerson('own'), 'mineShare')
  assert.equal((await db.slates.findOne({ _id: 'mine' })).userId, 'own')
})

test('a team\'s slate in the trash is its owner\'s to restore, list and delete for good only while they are in the team', async () => {
  await trash.put({ _id: 'mine' }, { by: 'lee' })
  assert.equal((await trash.lookup(asPerson('lee'), 'mineShare')).mayRestore, true)
  const out = [
    { orgId: 'B', teams: [team('B')] },
    { orgId: 'B', teams: [team('A', { disabled: true }), team('B')] },
  ]
  for (const set of out) {
    await db.users.updateOne({ _id: 'lee' }, { $set: set })
    assert.equal((await trash.lookup(asPerson('lee'), 'mineShare')).mayRestore, false)
    assert.equal((await trash.list(asPerson('lee'))).total, 0)
    assert.equal((await trash.purgeAll(asPerson('lee'))).purged, 0)
    await assert.rejects(trash.restore(asPerson('lee'), 'mineShare'), { status: 404, code: 'not_found' })
    await assert.rejects(trash.purge(asPerson('lee'), 'mineShare'), { status: 404, code: 'not_found' })
  }
  // in the team, whichever team is their current one
  await db.users.updateOne({ _id: 'lee' }, { $set: { orgId: 'B', teams: [team('A'), team('B')] } })
  assert.equal((await trash.restore(asPerson('lee'), 'mineShare')).restored, true)
})

test('a team\'s owner restores a slate whose owner is out of the team, and it is then theirs', async () => {
  await db.slates.insertMany([
    { _id: 'pats', shareId: 'pats', userId: 'pat', orgId: 'A', nodes: [], options: {} },
    { _id: 'inB', shareId: 'inB', userId: 'lee', orgId: 'B', nodes: [], options: {} },
  ])
  for (const _id of ['mine', 'pats', 'inB']) await trash.put({ _id })
  assert.deepEqual((await trash.list(asPerson('own'))).slates, [], 'a teammate\'s trash is theirs')
  const out = [
    { orgId: 'B', teams: [team('A', { disabled: true }), team('B')] },
    { orgId: 'A', teams: [team('A')], isDisabled: true },
    { orgId: 'B', teams: [team('B')], isDisabled: false },
  ]
  for (const set of out) {
    await db.users.updateOne({ _id: 'lee' }, { $set: set })
    const seen = await trash.list(asPerson('own'))
    assert.deepEqual([seen.slates.map((s) => [s.shareId, s.yours]), seen.total], [[['mineShare', true]], 1])
    assert.equal((await trash.lookup(asPerson('pat'), 'mineShare')).mayRestore, false)
    await assert.rejects(trash.restore(asPerson('pat'), 'mineShare'), { status: 404, code: 'not_found' })
    await assert.rejects(trash.restore(asPerson('lee'), 'mineShare'), { status: 404, code: 'not_found' })
  }
  await assert.rejects(trash.restore(asPerson('own'), 'patsShare'), { status: 404 })
  await assert.rejects(trash.restore(asPerson('own'), 'pats'), { status: 404, code: 'not_found' })
  assert.ok((await trash.lookup(asPerson('pat'), 'pats')).mayRestore, 'it is there, and Pat\'s')
  await trash.restore(asPerson('own'), 'mineShare')
  const back = await db.slates.findOne({ _id: 'mine' })
  assert.deepEqual([back.userId, back.formerOwnerId, back.orgId], ['own', 'lee', 'A'])
})

test('the owner of a project who restores a leaver\'s slate keeps it; a teammate\'s goes back to them', async () => {
  await db.projects.insertOne({ _id: 'bio', ownerId: 'pat', orgId: 'A', rootId: 'bio', parentId: null, depth: 0, name: 'Biology' })
  await db.slates.updateOne({ _id: 'mine' }, { $set: { projectId: 'bio' } })
  await trash.put({ _id: 'mine' })
  await trash.restore(asPerson('pat'), 'mineShare')
  assert.equal((await db.slates.findOne({ _id: 'mine' })).userId, 'lee')
  await trash.put({ _id: 'mine' })
  await db.users.updateOne({ _id: 'lee' }, { $set: { orgId: 'B', teams: [team('B')] } })
  await trash.restore(asPerson('pat'), 'mineShare')
  assert.deepEqual([(await db.slates.findOne({ _id: 'mine' })).userId, (await db.slates.findOne({ _id: 'mine' })).formerOwnerId], ['pat', 'lee'])
})

test('a deleted team\'s slates in the trash stay their owner\'s to restore or delete for good', async () => {
  await db.slates.insertOne({ _id: 'other', shareId: 'other', userId: 'lee', orgId: 'A', nodes: [], options: {} })
  for (const _id of ['mine', 'other']) await trash.put({ _id })
  await db.users.updateOne({ _id: 'lee' }, { $set: { orgId: 'B', teams: [team('B')] } })
  await db.organizations.deleteOne({ _id: 'A' })
  assert.equal((await trash.list(asPerson('lee'))).total, 2)
  await trash.restore(asPerson('lee'), 'mineShare')
  assert.equal((await db.slates.findOne({ _id: 'mine' })).userId, 'lee')
  assert.equal((await trash.purge(asPerson('lee'), 'other')).purged, true)
  assert.doesNotMatch(readFileSync('server/methods/organizations.js', 'utf8').split('async function deleteTeamOnly')[1].split('\n}\n')[0], /purgeTrashOf/)
})

// (what each does, over a database: hand-over-work.test.mjs)
test('every way out of a team hands the trash over: leaving, removal by an admin, a directory', () => {
  const read = (path) => readFileSync(path, 'utf8')
  assert.match(read('server/teams/hand-over-work.mjs'), /await handOverTrash\(orgId, from, to\)/)
  assert.match(read('server/teams/store.js'), /handOverWork\(\{ orgId, from: fromUserId, to: owner\._id \}\)/)
  const removal = read('server/methods/team-member-slates.js')
  const kept = removal.slice(removal.indexOf('async function outOfTeam('), removal.indexOf('Meteor.methods({'))
  assert.match(kept, /handOverWork\(\{ orgId, from: memberId, to: to\.id, /)
  const scim = read('server/scim/meteor.js')
  assert.match(scim.slice(scim.indexOf('async moveSlates('), scim.indexOf('const gate = ')), /handOverWork\(\{ orgId, from, to, /)
  const roster = read('server/roster/meteor.js')
  assert.match(roster.slice(roster.indexOf('async leftTeam(')), /projectsCore\.personLeftTeam\(userId, orgId, \{ keepDrives: true, keepUntil: until \}\)/, 'a roster never gives their projects away')
})

// ---------- comments ----------

const comment = { _id: 'c1', slateId: 'plan', nodeId: 'a', createdByUserId: 'lee', text: 'Hi @pat', mentionedTeamMembers: ['pat'] }

test('your old comment is yours to edit while you may comment on the slate, and to delete while you may read it', async () => {
  const update = (userId, fields = ['text']) => rules.comments.update(userId, comment, fields)
  const remove = (userId) => rules.comments.remove(userId, comment)
  assert.equal(await update('lee'), true)
  assert.equal(await remove('lee'), true)
  assert.equal(await update('lee', ['slateId']), false)
  assert.equal(await update('own'), false, 'never another person\'s')
  assert.equal(await remove('own'), false)
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'COMMENT' } })
  assert.equal(await update('lee'), true)
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'READ' } })
  assert.equal(await update('lee'), false)
  assert.equal(await remove('lee'), true, 'taking your words back needs only that you may read the slate')
  await loseAccess()
  assert.equal(await update('lee'), false)
  assert.equal(await remove('lee'), false)
})

test('a comment tells the people it names while its author may comment on the slate', async () => {
  await db.comments.insertOne(comment)
  await db.slateAccess.insertOne({ ...grant('READ'), _id: 'g2', userId: 'pat', accessKey: 'k2' })
  const tell = () => call('lee', 'messages.recreateMessagesForComment', { commentId: 'c1', text: 'Hi @pat' })
  // the answer says whom of the people offered it did not tell, nothing else (messages.js)
  assert.deepEqual(await tell(), { missed: [] })
  assert.deepEqual((await db.messages.find({ commentId: 'c1' }).toArray()).map((row) => row.userId), ['pat'])
  await loseAccess()
  await db.messages.deleteMany({})
  assert.equal(await tell(), null)
  assert.equal(await db.messages.countDocuments({}), 0)
})

// ---------- versions ----------

test('the versions you kept of a slate are listed while you may keep versions of it', async () => {
  await db.slateSnapshots.insertMany([
    { _id: 'v1', slateId: 'mine', userId: 'lee', snapshot: '{"nodes":[]}', created: new Date(1) },
    { _id: 'v2', slateId: 'mine', userId: 'own', snapshot: '{"nodes":[]}', created: new Date(2) },
  ])
  const list = (userId) => call(userId, 'slates.getSnapshots', { slateId: 'mine', skip: 0, limit: 10 })
  assert.deepEqual((await list('lee')).snaps.map((row) => row._id), ['v1'])
  await teamsCore.leave('lee', 'A')
  assert.deepEqual(await list('lee'), [])
  assert.deepEqual((await list('own')).snaps.map((row) => row._id), ['v2'])
})

test('words of theirs that went under a teammate\'s save: only for a member of the slate\'s team who may still edit it as they look, never on a class slate', async () => {
  const words = (_id, userId) => ({ _id, slateId: 'plan', userId, kept: 'words', words: [{ id: 'a', text: `${userId} wrote this`, at: 1 }], snapshot: '{"nodes":[]}', created: new Date(1) })
  await db.users.insertMany([
    person('gus', null, [], { isAnonymous: true, profile: {} }),
    person('stu', 'A', [team('A')], { classroom: { student: true } }),
    person('out', 'B', [team('B')]),
  ])
  await db.slateAccess.insertMany(['gus', 'stu', 'out', 'pat'].map((userId) => ({ ...grant('EDIT'), _id: `g-${userId}`, userId, accessKey: `k-${userId}` })))
  await db.slateSnapshots.insertMany(['lee', 'own', 'gus', 'stu', 'out'].map((userId) => words(`w-${userId}`, userId)))
  const seen = async (userId) => {
    const all = await call(userId, 'slates.getSnapshots', { slateId: 'plan', skip: 0, limit: 10 })
    assert.equal((all.snaps ?? []).length, 0, 'not among the versions to click')
    const { version } = await call(userId, 'slates.getSnapshots', { slateId: 'plan', versionId: `w-${userId}` })
    return [(all.words ?? []).map((row) => row.words[0].text), Boolean(version)]
  }
  for (const userId of ['lee', 'own']) assert.deepEqual(await seen(userId), [[`${userId} wrote this`], true], userId)
  // a guest with an account, a student, somebody of another team, and a teammate whose words these are not
  for (const userId of ['gus', 'stu', 'out', 'pat']) assert.deepEqual(await seen(userId), [[], false], userId)
  assert.equal((await call('pat', 'slates.getSnapshots', { slateId: 'plan', versionId: 'w-lee' })).version, null)
  // nor a guest on a slate of their own
  await db.slates.insertOne({ _id: 'guests', shareId: 'guests', userId: 'gus', nodes: [], options: { name: 'Guest', isUnlisted: true } })
  await db.slateSnapshots.insertOne({ ...words('w-own-guest', 'gus'), slateId: 'guests' })
  assert.deepEqual((await call('gus', 'slates.getSnapshots', { slateId: 'guests', skip: 0, limit: 10 })).words, [])
  // may no longer edit it
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'READ' } })
  assert.deepEqual(await seen('lee'), [[], false])
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'EDIT' } })
  // it was moved into a class since
  await db.projects.insertOne({ _id: 'class', orgId: 'A', userId: 'own', roster: { connectionId: 'c' } })
  await db.slates.updateOne({ _id: 'plan' }, { $set: { projectId: 'class' } })
  for (const userId of ['lee', 'own']) assert.deepEqual(await seen(userId), [[], false], userId)
})

test('someone who may only edit a slate is listed the slate as it was before each restore of theirs, and nothing once they may not', async () => {
  const kept = (_id, userId, at, more = {}) => ({ _id, slateId: 'plan', userId, snapshot: '{"nodes":[]}', created: new Date(at), ...more })
  await db.slateSnapshots.insertMany([
    kept('own1', 'own', 1), kept('ownBefore', 'own', 2, { kept: 'before' }),
    kept('lee1', 'lee', 3), kept('leeBefore', 'lee', 4, { kept: 'before' }),
  ])
  const list = async (userId) => { const got = await call(userId, 'slates.getSnapshots', { slateId: 'plan', skip: 0, limit: 10 }); return [got.count, (got.snaps ?? []).map((row) => row._id)] }
  assert.deepEqual(await list('own'), [2, ['ownBefore', 'own1']])
  assert.deepEqual(await list('lee'), [1, ['leeBefore']])
  assert.deepEqual(await list('pat'), [undefined, []])
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'READ' } })
  assert.deepEqual(await list('lee'), [undefined, []])
  assert.deepEqual(await call(null, 'slates.getSnapshots', { slateId: 'plan', skip: 0, limit: 10 }), [])
})

test('a page that opens the slate learns who put a version back since it last had it, only for someone who may edit it, and only that', async () => {
  const restore = (_id, userId, all, more = {}) => ({ _id, slateId: 'plan', userId, createdAt: new Date(all), restored: { all, notes: ['a note'], removed: [], settings: [] }, ...more })
  await db.slateOperationRuns.insertMany([restore('r1', 'own', 5), restore('r2', 'lee', 9), { _id: 'edit', slateId: 'plan', userId: 'own', createdAt: new Date(20) }])
  const open = (userId, putBackSince) => call(userId, 'slates.open', { shareId: 'planShare', putBackSince })
  assert.deepEqual(await open('own', 0), { putBack: { at: new Date(9), name: 'lee', agent: false } })
  assert.equal((await open('lee', 0)).putBack.at.getTime(), 5, 'lee put back the last one')
  assert.deepEqual([await open('own', 9), await open('lee', 5)], [{ putBack: null }, { putBack: null }])
  assert.deepEqual([await open('own', { $gt: 0 }), await open('own', '0'), await open('own', null)], [null, null, null])
  assert.equal(await open('pat', 0), null)
  assert.equal(await open(null, 0), null)
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'READ' } })
  assert.equal(await open('lee', 0), null)
})

// ---------- published presentations ----------

const slateRow = () => db.slates.findOne({ _id: 'plan' })
const playing = async () => (await publishedDeckOf(await slateRow()))?._id ?? null
const LAYOUT = JSON.stringify({ nodes: [{ id: 'a', text: 'First', x: 0, y: 0, width: 100, height: 40 }] })
const publish = (userId) => call(userId, 'presentations.publish', { slateShareId: 'planShare', version: 1, svg: '<svg/>', rawSVG: '<svg/>', presentationData: LAYOUT, viewpoints: DECK.viewpoints })

test('a published presentation stays up when its author leaves, and is then the team\'s to take down', async () => {
  await db.slatePresentations.insertMany([deck('d1', 'lee', { presentationData: LAYOUT }), deck('draft', 'lee', { version: 2 })])
  await publish('lee')
  assert.equal((await db.slatePresentations.findOne({ _id: 'd1' })).publishedFor, 'planShare')
  await loseAccess()
  await teamsCore.leave('lee', 'A')
  assert.equal(await playing(), 'd1')
  const anyone = await call(null, 'presentations.forPlayer', { slateShareId: 'planShare', asPublished: true })
  assert.equal(anyone.presentation._id, 'd1')
  await assert.rejects(call('lee', 'presentations.unpublish', { presentationId: 'd1' }), { error: 'slate-denied' })
  await assert.rejects(call('lee', 'presentations.update', { presentationId: 'd1', name: 'Changed' }), { error: 'slate-denied' })
  await assert.rejects(publish('lee'), { error: 'slate-denied' })
  assert.equal(await playing(), 'd1')
  // the one they never published is still theirs
  await call('lee', 'presentations.update', { presentationId: 'draft', name: 'Mine' })
  assert.equal((await db.slatePresentations.findOne({ _id: 'draft' })).name, 'Mine')
  // someone who cannot edit the slate does not take it down; its owner sees it and does
  await assert.rejects(call('pat', 'presentations.unpublish', { presentationId: 'd1' }), { error: 'slate-denied' })
  assert.equal((await call('pat', 'presentations.forPlayer', { slateShareId: 'planShare', asPublished: false })).publishedByOther, null)
  assert.deepEqual((await call('own', 'presentations.forPlayer', { slateShareId: 'planShare', asPublished: false })).publishedByOther, { _id: 'd1', author: 'lee' })
  await call('own', 'presentations.unpublish', { presentationId: 'd1' })
  assert.equal(await playing(), null)
  assert.equal('publishedFor' in await db.slatePresentations.findOne({ _id: 'd1' }), false)
})

test('a presentation\'s author: whoever is not in the team gets a name the author gave, never a part of an address', async () => {
  await db.users.updateOne({ _id: 'lee' }, { $unset: { profile: 1 }, $set: { emails: [{ address: 'lee.start@school.example' }] } })
  await db.slatePresentations.insertOne(deck('d1', 'lee', { presentationData: LAYOUT, author: 'lee.start' }))
  await publish('lee')
  const authorFor = async (userId) => (await call(userId, 'presentations.forPlayer', { slateShareId: 'planShare', asPublished: true })).presentation.author
  assert.equal(await authorFor(null), null)
  assert.equal(await authorFor('lee'), 'lee.start')
  assert.equal(await authorFor('own'), 'lee.start')
  await db.users.updateOne({ _id: 'lee' }, { $set: { profile: { firstName: 'Lee', lastName: 'Fox' } } })
  assert.equal(await authorFor(null), 'Lee Fox')
  assert.equal((await db.slatePresentations.findOne({ _id: 'd1' })).author, 'lee.start', 'as stored')
  // the page's own description and the embed read it the same way
  for (const [file, words] of [['startup.js', /withShownAuthor\(await deckGivenOut\(await publishedDeckOf\(row\)\), row\)/], ['oembed/meteor.js', /withShownAuthor\(await deckGivenOut\(await publishedDeckOf\(slate\)\), slate\)/]])
    assert.match(readFileSync(new URL('../web/app/server/' + file, import.meta.url), 'utf8'), words)
})

test('publishing takes the place of a deck whose author can no longer edit the slate, and of no other', async () => {
  await db.slatePresentations.insertMany([
    deck('d1', 'lee', { isPublished: true, publishedFor: 'planShare', updated: 99 }),
    deck('d2', 'own', { presentationData: LAYOUT }),
  ])
  await publish('own')
  assert.equal((await db.slatePresentations.findOne({ _id: 'd1' })).isPublished, true, 'an editor\'s own published deck stays theirs')
  await loseAccess()
  await publish('own')
  assert.equal(await playing(), 'd2')
  assert.equal((await db.slatePresentations.findOne({ _id: 'd1' })).isPublished, undefined)
})

test('in last term\'s class, which nobody edits, its author still in the project takes their deck down; one no longer in it does not', async () => {
  await db.projects.insertOne({ _id: 'bio', ownerId: 'own', orgId: 'A', rootId: 'bio', parentId: null, depth: 0, name: 'Biology', lastTerm: true })
  await db.slates.updateOne({ _id: 'plan' }, { $set: { projectId: 'bio' } })
  await loseAccess()
  await db.slatePresentations.insertOne(deck('d1', 'lee', { isPublished: true, publishedFor: 'planShare' }))
  await assert.rejects(call('lee', 'presentations.unpublish', { presentationId: 'd1' }), { error: 'slate-denied' })
  await db.projectAccess.insertOne({ _id: 'lee-bio', projectId: 'bio', kind: 'user', userId: 'lee', role: 'editor' })
  assert.equal(await canEditSlate('lee', await slateRow()), false)
  await assert.rejects(call('pat', 'presentations.unpublish', { presentationId: 'd1' }), { error: 'slate-denied' })
  await call('lee', 'presentations.unpublish', { presentationId: 'd1' })
  assert.equal(await playing(), null)
})

test('a deck no editor published never plays, whatever slate its mark names', async () => {
  await db.slatePresentations.insertMany([
    deck('d1', 'eve', { orgId: null, isPublished: true }),
    deck('d2', 'eve', { orgId: null, isPublished: true, publishedFor: 'anotherShare' }),
    deck('d3', 'eve', { orgId: null, publishedFor: 'planShare' }),
  ])
  assert.equal(await playing(), null)
})

test('a deck published before the mark stays up when its author leaves; one whose link plays nothing then is not brought back', async () => {
  await db.slates.insertMany([
    { _id: 'named2', shareId: 'named2Share', userId: 'own', orgId: 'A', nodes: [], options: { isPrivate: true } },
    { _id: 'inB', shareId: 'inBShare', userId: 'lee', orgId: 'B', nodes: [], options: { isPrivate: true } },
  ])
  await db.slatePresentations.insertMany([
    deck('named', 'lee', { isPublished: true }),
    deck('own', 'lee', { slateShareId: 'mineShare', isPublished: true }),
    deck('down', 'lee', { slateShareId: 'named2Share', isPublished: true }),
    deck('gone', 'lee', { slateShareId: 'noSuchSlate', isPublished: true }),
    deck('draft', 'lee', { version: 2 }),
  ])
  const plays = async (_id) => (await publishedDeckOf(await db.slates.findOne({ _id })))?._id ?? null
  assert.deepEqual([await plays('plan'), await plays('mine'), await plays('named2')], ['named', 'own', null])
  await teamsCore.leave('lee', 'A')
  assert.equal(await canEditSlate('lee', await slateRow()), false)
  assert.deepEqual([await plays('plan'), await plays('mine'), await plays('named2')], ['named', 'own', null])
  assert.deepEqual((await db.slatePresentations.find({ publishedFor: { $exists: true } }).toArray()).map((row) => row._id).sort(), ['named', 'own'])
  await assert.rejects(call('lee', 'presentations.unpublish', { presentationId: 'named' }), { error: 'slate-denied' })
})

test('for someone who left before names ended, a published link answers as release 2.68.1 does, up or down', async () => {
  const released = await import('./fixtures/published-links/slate-role-2.68.1.mjs')
  const shown = { private: { isPrivate: true }, public: { isPublic: true }, unlisted: { isUnlisted: true } }
  const gone = {
    'in the team': {},
    'left, or was removed': { orgId: 'B', teams: [team('B')] },
    'turned off by a directory, in other teams too': { orgId: 'B', teams: [team('A', { disabled: true }), team('B')] },
    'the account turned off by a directory': { isDisabled: true, disabledBy: 'scim' },
    'in no team': { orgId: null, teams: [] },
    'an admin of the team': { admin: true },
    'an admin of it once': { orgId: 'B', teams: [team('B')], admin: true },
  }
  // the slate under a course slate's own id: a mark counts only there
  const mark = { compiled: true, itemId: 'own-course', version: 1, key: 'era' }
  const id = courseSlateId(mark.itemId, mark.version, mark.key)
  const { _id: _plan, ...plan } = await slateRow()
  await db.slates.deleteOne({ _id: 'plan' })
  await db.slates.insertOne({ _id: id, ...plan })
  const courseRow = () => db.slates.findOne({ _id: id })
  const roles = [null, 'NONE', 'READ', 'COMMENT', 'EDIT']
  let cases = 0
  let up = 0
  let keptOnly = 0
  await db.slatePresentations.insertOne(deck('d1', 'lee', { isPublished: true }))
  for (const [now, options] of Object.entries(shown)) for (const [who, state] of Object.entries(gone)) for (const compiled of [false, true])
    for (const namedAs of Object.keys(shown)) for (const named of roles) for (const general of roles) {
      const { admin = false, ...account } = state
      await db.users.replaceOne({ _id: 'lee' }, person('lee', 'A', [team('A'), team('B')], account))
      await db.permissions.deleteMany({})
      if (admin) await db.permissions.insertOne({ _id: 'p', userId: 'lee', orgId: 'A', claimId: 'admin' })
      await db.slates.updateOne({ _id: id }, { $set: { options: { ...options, ...(compiled && { learn: mark }) } } })
      await db.slateAccess.deleteMany({})
      const row = { _id: 'n', slateId: id, type: namedAs, userId: 'lee', orgId: 'A', accessKey: 'k1', slateAccessPermissionId: named }
      const link = { _id: 'g', slateId: id, type: now, userId: null, accessKey: 'k2', slateAccessPermissionId: general }
      const rows = [...(named ? [row] : []), ...(general ? [link] : [])]
      const lee = await db.users.findOne({ _id: 'lee' })
      const want = released.resolveSlateRole(await courseRow(), lee, admin && lee.orgId === 'A', rows, undefined, null) === 'EDIT' ? 'd1' : null
      const label = `${now}, ${who}, named ${named} while ${namedAs}, anyone ${general}${compiled ? ', a course' : ''}`
      if (rows.length) await db.slateAccess.insertMany(rows)
      assert.equal((await publishedDeckOf(await courseRow()))?._id ?? null, want, label)
      cases += 1
      if (want) up += 1
      if (want && !await canEditSlate('lee', await courseRow())) keptOnly += 1
      // the same once the name has ended, when they join again or leave now
      if (named) {
        await db.slateAccess.updateOne({ _id: 'n' }, { $set: { slateAccessPermissionId: 'NONE', endedAt: new Date(), endedWhy: 'left the team', endedRole: named } })
        assert.equal((await publishedDeckOf(await courseRow()))?._id ?? null, want, `${label}, ended`)
      }
    }
  assert.equal(cases, 3 * 7 * 2 * 3 * 5 * 5)
  assert.ok(up > 100 && up < cases - 100 && keptOnly > 10, `${up} up, ${keptOnly} of them only by the name they had`)
})

test('a project\'s editor who left before their share ended keeps a published link up, as release 2.68.1 does; the API plays what the page plays', async () => {
  const { deps } = await import(`${app}/actions/mount.js`)
  const { playedDeckOf } = await import(`${app}/actions/presentations.mjs`)
  await db.projects.insertOne({ _id: 'bio', ownerId: 'own', orgId: 'A', rootId: 'bio', parentId: null, depth: 0, name: 'Biology' })
  await db.projectAccess.insertOne({ _id: 'lee-bio', projectId: 'bio', kind: 'user', userId: 'lee', role: 'editor' })
  await db.slates.updateOne({ _id: 'plan' }, { $set: { projectId: 'bio' } })
  await db.slatePresentations.insertOne(deck('d1', 'lee', { isPublished: true }))
  await db.users.updateOne({ _id: 'lee' }, { $set: { orgId: 'B', teams: [team('B')] } })
  const api = async () => (await playedDeckOf(deps, 'planShare', { kind: 'person', userId: 'own' }, await slateRow()).catch(() => null))?._id ?? null
  await loseAccess()
  assert.deepEqual([await playing(), await api()], ['d1', 'd1'])
  await db.projectAccess.deleteMany({})
  assert.deepEqual([await playing(), await api()], [null, null])
  await db.slateAccess.insertOne(grant('EDIT'))
  assert.deepEqual([await playing(), await api(), await canEditSlate('lee', await slateRow())], ['d1', 'd1', false])
})

test('every way out of a team or a class keeps what was published up, before any access ends; no job over stored decks does', () => {
  const read = (path) => readFileSync(path, 'utf8')
  // the slates' access rows end in deleteSlatesForGood (deleted-slates/core.mjs removeParts), so it is the first access to end
  const first = (text, a, b) => { const [i, j] = [text.search(a), text.search(b)]; assert.ok(i >= 0 && j > i, `${a} before ${b}`) }
  const leave = read('server/teams/teams-core.mjs')
  first(leave.slice(leave.indexOf('async function leave(')), /io\.keepPublished\?\.\(userId\)/, /io\.handOverSlates\(/)
  const removal = read('server/methods/team-member-slates.js')
  first(removal.slice(removal.indexOf('async function outOfTeam(')), /await keepPublishedDecks\(memberId\)/, /await move\(\)/)
  const scim = read('server/scim/service.mjs')
  first(scim.slice(scim.indexOf('async function turnOff(')), /store\.keepPublished\?\.\(user\._id\)/, /runDeprovision\(plan/)
  const roster = read('server/roster/service.mjs')
  first(roster.slice(roster.indexOf('async function seatPeople(')), /io\.keepPublished\?\.\(identity\.userId\)/, /projectAccess\.deleteOne/)
  const teams = read('server/methods/organizations.js')
  first(teams.slice(teams.indexOf('async function deleteTeamOnly')), /keepPublishedDecks\(user\._id\)/, /deleteSlatesForGood\(/)
  for (const file of ['server/teams/store.js', 'server/scim/meteor.js', 'server/roster/meteor.js']) assert.match(read(file), /keepPublished: keepPublishedDecks/)
  assert.doesNotMatch(read('server/startup.js'), /publishedFor|keepPublished|published-for/)
})
