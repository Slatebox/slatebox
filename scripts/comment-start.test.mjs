// Starting a comment on a new bubble (comments.start), at the real door the page calls: the same people as comments.add,
// the bubble and the comment stored together at the slate's next revision, one comment however often it is sent, and the
// bubble that goes with its starter's last comment. The page's half: comment-bubble-page.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/comment-start.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { createRequire } from 'node:module'
import { meteor } from './meteor-stubs.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

await import('../web/app/server/methods/comments.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/publications.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const { Comments } = await import('../web/app/imports/api/common/models.js')
const { bubbleOfPlan, bubbleOptions, removeBubblePlan } = await import('../web/app/imports/api/common/comment-bubble.mjs')
const { Meteor, db } = meteor
Meteor.methods(ddpMethodsFor(registry, registry.list().filter((action) => action.id.startsWith('comments.')), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: ['slates:read', 'slates:write', 'slates:delete'],
}))

const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const slate = (id, projectId, more = {}) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', projectId, sharingRevision: 1, revision: 4, nodes: [note('n1'), note('n2')], options: { id, name: `Plan ${id}`, isPrivate: true, ...more } })
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
async function link(role) {
  await projectsCore.share(owner, 'drive', { link: role })
  return (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
}
beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([
    member('owner', 'A', { isOrgOwner: true }), member('mate', 'A'), member('eve', 'B'), member('bob', 'B'),
    member('stu', 'B', { classroom: { student: true } }), member('off', 'B'), { _id: 'gus', isAnonymous: true },
  ])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  await db.slates.insertMany([slate('s1', 'drive'), slate('s2', null, { isPrivate: false, isUnlisted: true })])
  // a teacher taken off the roster of the class this project is
  await db.rosterConnections.insertOne({ _id: 'r1', source: 'csv', scope: 'district', ownerUserId: 'district' })
  await db.rosterIdentities.insertOne({ _id: 'i1', connectionId: 'r1', externalId: 't1', userId: 'off', role: 'teacher', archivedAt: new Date() })
  await db.rosterClasses.insertOne({ _id: 'k1', connectionId: 'r1', teacherUserId: 'off', coTeacherIds: [], projectId: 'drive', orgId: 'A' })
})
const slateLink = (role) => db.slateAccess.insertOne({ _id: 'g1', slateId: 's2', type: 'unlisted', userId: null, accessKey: 'AAAA1111', slateAccessPermissionId: role })

const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const said = async (promise) => { try { return { ok: await promise } } catch (error) { return { no: error.details?.status ?? error.error, why: error.reason } } }
let tries = 0
const start = (userId, key, { id = 's1', name = `try-${tries += 1}`, ...more } = {}) =>
  said(meteor.call('comments.start', as(userId), { shareId: `share-${id}`, x: 300, y: 200, text: 'Right here', ...more }, { idempotencyKey: name, ...(key && { projectKey: key }) }))
const add = (userId, key, id = 's1') =>
  said(meteor.call('comments.add', as(userId), { shareId: `share-${id}`, noteId: 'n1', text: 'On a note' }, key ? { projectKey: key } : undefined))
const stored = (id = 's1') => db.slates.findOne({ _id: id })
const bubbles = async (id = 's1') => (await stored(id)).nodes.filter((node) => node.options.isComment)

test('who may comment on a note may start a comment, and nobody else: the same answers, person by person and link by link', async () => {
  await projectsCore.share(owner, 'drive', { userId: 'mate', role: 'editor' })
  const people = ['owner', 'mate', 'eve', 'stu', 'off', 'gus', null]
  const by = async (key, id) => Object.fromEntries(await Promise.all(people.map(async (who) => {
    const [on, started] = [await add(who, key, id), await start(who, key, { id })]
    assert.deepEqual([started.no, started.no && started.why], [on.no, on.no && on.why], `${who} ${id} ${key ? 'by the link' : ''}`)
    return [who, started.no ?? 'started']
  })))
  assert.deepEqual(await by(null, 's1'), { owner: 'started', mate: 'started', eve: 404, stu: 404, off: 404, gus: 403, null: 401 }, 'their own right')
  assert.deepEqual(await by(await link('viewer'), 's1'), { owner: 'started', mate: 'started', eve: 403, stu: 403, off: 404, gus: 403, null: 401 }, 'a project link for viewing')
  const commenting = await by(await link('commenter'), 's1')
  assert.equal(commenting.eve, 'started', 'a project link for commenting')
  assert.deepEqual([commenting.off, commenting.gus, commenting.null], [404, 403, 401])
  assert.equal((await by(await link('editor'), 's1')).eve, 'started', 'a project link for editing')
  await slateLink('READ')
  assert.equal((await by(null, 's2')).eve, 403, 'the slate\'s own link for viewing')
  await db.slateAccess.updateOne({ _id: 'g1' }, { $set: { slateAccessPermissionId: 'COMMENT' } })
  assert.equal((await by(null, 's2')).eve, 'started', 'the slate\'s own link for commenting')
})

test('a slate of last term\'s class stays as it is, for its owner too', async () => {
  const key = await link('commenter')
  await db.projects.updateOne({ _id: 'drive' }, { $set: { lastTerm: true } })
  for (const who of ['owner', 'eve']) assert.equal((await start(who, key)).no, (await add(who, key)).no ?? 'refused', who)
  assert.deepEqual([(await stored()).revision, (await bubbles()).length, await db.comments.countDocuments({})], [4, 0, 0])
})

test('the bubble and its comment are stored together: the next revision, everything else on the slate as it was', async () => {
  await slateLink('COMMENT')
  const before = await stored('s2')
  const { ok } = await start('eve', null, { id: 's2', x: 312.456, y: -40 })
  const after = await stored('s2')
  assert.equal(after.revision, before.revision + 1)
  assert.deepEqual(after.nodes.slice(0, 2), before.nodes, 'the other notes and their order')
  const { searchText: _s, ...options } = after.options
  for (const [key, value] of Object.entries(before.options)) assert.deepEqual(options[key], value, key)
  const [bubble] = await bubbles('s2')
  assert.equal(after.nodes.length, 3)
  const { startedBy, ...look } = bubble.options
  assert.deepEqual(look, bubbleOptions({ id: ok.noteId, x: 312.46, y: -40 }), 'the look every bubble has')
  assert.ok(startedBy && !startedBy.includes('eve'), 'no account is named on the slate')
  const [comment] = await db.comments.find({ slateId: 's2' }).toArray()
  assert.deepEqual([comment._id, comment.nodeId, comment.text, comment.createdByUserId], [ok.commentId, ok.noteId, 'Right here', 'eve'])
  // what open pages draw it from
  const [run] = await db.slateOperationRuns.find({ slateId: 's2' }).toArray()
  assert.deepEqual([run.revision, run.slateShareId, bubbleOfPlan(run.plan)], [after.revision, 'share-s2', bubble.options])
})

test('a second press or a call sent again makes one comment; another comment makes another bubble', async () => {
  await slateLink('COMMENT')
  const [one, two] = await Promise.all([start('eve', null, { id: 's2', name: 'same' }), start('eve', null, { id: 's2', name: 'same' })])
  const again = await start('eve', null, { id: 's2', name: 'same' })
  assert.ok(one.ok?.commentId)
  assert.deepEqual([two.ok, again.ok], [one.ok, one.ok])
  assert.deepEqual([(await bubbles('s2')).length, await db.comments.countDocuments({ slateId: 's2' })], [1, 1])
  await start('eve', null, { id: 's2', name: 'other' })
  assert.deepEqual([(await bubbles('s2')).length, await db.comments.countDocuments({ slateId: 's2' })], [2, 2])
  assert.equal((await said(meteor.call('comments.start', as('eve'), { shareId: 'share-s2', x: 1, y: 1, text: 'No name' }))).no, 400, 'a try has a name')
})

// An open drawer's list looks again when Meteor itself writes a comment (its lists have a limit, and are otherwise looked at every
// ten seconds): so one write of Meteor's own once everything is stored, and none for a comment that was not.
test('open drawers are told of a started comment once it is stored, and of one that failed nothing', async () => {
  await slateLink('COMMENT')
  const told = []
  const own = Object.getOwnPropertyDescriptor(Comments, 'updateAsync')
  Comments.updateAsync = async function updateAsync(selector, ...rest) {
    told.push({ id: selector._id, stored: await db.comments.countDocuments({ _id: selector._id }), bubbles: (await bubbles('s2')).length })
    return Object.getPrototypeOf(Comments).updateAsync.call(this, selector, ...rest)
  }
  try {
    const { ok } = await start('eve', null, { id: 's2' })
    assert.deepEqual(told, [{ id: ok.commentId, stored: 1, bubbles: 1 }])
    const [comment] = await db.comments.find({ slateId: 's2' }).toArray()
    assert.deepEqual([comment.text, comment.resolved, comment.slateId], ['Right here', false, 's2'], 'the comment as it was posted')
    const insert = db.slateOperationRuns.insertOne
    db.slateOperationRuns.insertOne = async () => { throw new Error('the database went away') }
    try { assert.ok((await start('eve', null, { id: 's2' })).no) } finally { db.slateOperationRuns.insertOne = insert }
    assert.equal(told.length, 1)
  } finally { if (own) Object.defineProperty(Comments, 'updateAsync', own); else delete Comments.updateAsync }
  // a list that could not be told is not a comment that failed
  Comments.updateAsync = async () => { throw new Error('busy') }
  try { assert.ok((await start('eve', null, { id: 's2' })).ok?.commentId) } finally { delete Comments.updateAsync }
})

test('its words and its place have limits: the words those of any comment, the place kept on the canvas', async () => {
  for (const more of [{ text: '' }, { text: '   ' }, { text: 'x'.repeat(4001) }, { x: 'left' }, { y: null }, { x: undefined }, { nodes: [] }, { noteId: 'n1' }, { backgroundColor: '#f00' }])
    assert.equal((await start('owner', null, more)).no, 400, JSON.stringify(more).slice(0, 40))
  assert.deepEqual([(await stored()).revision, (await bubbles()).length, await db.comments.countDocuments({})], [4, 0, 0], 'nothing was stored')
  assert.ok((await start('owner', null, { text: 'x'.repeat(4000), x: 1e12, y: -1e12 })).ok)
  assert.ok((await start('owner', null, { x: Number.NaN, y: Infinity })).ok)
  assert.deepEqual((await bubbles()).map(({ options }) => [options.xPos, options.yPos]), [[1_000_000, -1_000_000], [0, 0]])
})

test('the page alone starts one: no token does, and no tool or address names it', async () => {
  const action = registry.list().find((one) => one.id === 'comments.start')
  assert.deepEqual([action.principals, action.mounts.http ?? null, action.tool ?? null], [['person'], null, null])
  await assert.rejects(registry.run({ kind: 'agent', userId: 'owner', tokenId: 't', scopes: ['slates:write'] }, 'comments.start', { shareId: 'share-s1', x: 1, y: 1, text: 'x' }, { idempotencyKey: 'a' }), { status: 403 })
  assert.equal((await bubbles()).length, 0)
})

test('the bubble goes with its starter\'s last comment, and never with anybody else\'s', async () => {
  const key = await link('commenter')
  const remove = (who, commentId) => said(meteor.call('comments.remove', as(who), { shareId: 'share-s1', commentId }, { projectKey: key }))
  const on = async (who, noteId) => (await meteor.call('comments.add', as(who), { shareId: 'share-s1', noteId, text: `By ${who}` }, { projectKey: key })).commentId
  const mine = (await start('eve', key)).ok
  const second = await on('eve', mine.noteId)
  assert.ok((await remove('eve', mine.commentId)).ok)
  assert.equal((await bubbles()).length, 1, 'a comment of theirs is still there')
  const { revision } = await stored()
  assert.ok((await remove('eve', second)).ok)
  assert.deepEqual([(await bubbles()).length, (await stored()).revision], [0, revision + 1])
  assert.deepEqual((await stored()).nodes.map((node) => node.options.id), ['n1', 'n2'])
  const run = (await db.slateOperationRuns.find({ slateId: 's1' }).toArray()).at(-1)
  assert.deepEqual(run.plan.operations, [{ kind: 'delete_nodes', target: { ids: [mine.noteId] } }], 'open pages take it away')
  // as the engine of an open page takes it: it refuses a plan with no message
  const page = { options: { id: 's1' }, nodes: [note('n1'), { options: bubbleOptions({ id: mine.noteId }), relationships: { associations: [] } }] }
  assert.deepEqual(run.plan, removeBubblePlan(mine.noteId))
  assert.deepEqual(applyPlanToJSON(page, structuredClone(run.plan)).slate.nodes.map((node) => node.options.id), ['n1'])

  const shared = (await start('eve', key)).ok
  const bobs = await on('bob', shared.noteId)
  assert.equal((await remove('eve', bobs)).no, 403)
  assert.ok((await remove('eve', shared.commentId)).ok)
  assert.equal((await bubbles()).length, 1, 'Bob\'s comment is on it')
  assert.ok((await remove('bob', bobs)).ok)
  assert.equal((await bubbles()).length, 1, 'Bob did not start it')
  // a note, and a bubble an editor put there, stay whoever takes back their words
  const onNote = await on('eve', 'n1')
  assert.ok((await remove('eve', onNote)).ok)
  assert.ok((await stored()).nodes.some((node) => node.options.id === 'n1'))
  // once they may only read: their words go, the slate stays as it is
  const last = (await start('eve', key)).ok
  const viewing = await link('viewer')
  const at = (await stored()).revision
  assert.ok((await said(meteor.call('comments.remove', as('eve'), { shareId: 'share-s1', commentId: last.commentId }, { projectKey: viewing }))).ok)
  assert.equal((await stored()).revision, at)
})
