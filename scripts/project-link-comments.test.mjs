// Comments on a slate opened through a project's link (/canvas/<id>?p=<key>), at the real doors: the comments.* actions as the
// page calls them, the comments publication, the comment's own save, its mentions, and the deleted note's cascade. The link's
// role decides, in its own project only, asked at every call; the key stays out of everything that is stored or sent.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-comments.test.mjs
import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

await import('../web/app/server/methods/comments.js')
await import('../web/app/server/methods/messages.js')
await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/publications.js')
const { registry, deps } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { getSlatesForUser } = await import('../web/app/server/methods/slates.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Slates } = await import('../web/app/imports/api/common/models.js')
const { MARK_REST_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { Meteor, db } = meteor
Meteor.methods(ddpMethodsFor(registry, registry.list().filter((action) => action.id.startsWith('comments.')), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: ['slates:read', 'slates:write', 'slates:delete'],
}))

const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const slate = (id, projectId) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', projectId, sharingRevision: 1, nodes: [note('n1')], options: { id, name: `Plan ${id}`, isPrivate: true } })
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
/** The project's link at a role (none: switched off; rotate: a new key), by the project's own Share. */
async function link(role, projectId = 'drive', more = {}) {
  await projectsCore.share(owner, projectId, { link: role, ...more })
  return (await db.projectAccess.findOne({ projectId, kind: 'link' }))?.accessKey ?? null
}

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([
    member('owner', 'A', { isOrgOwner: true }), member('mate', 'A'),
    // eve reaches the project by its link alone; bob is on her team; gus is the guest account the link makes for a visitor
    member('eve', 'B'), member('bob', 'B'), { _id: 'gus', isAnonymous: true },
  ])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertMany([
    { _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' },
    { _id: 'folder', rootId: 'drive', parentId: 'drive', ownerId: 'owner', orgId: 'A', name: 'Inside' },
    { _id: 'other', rootId: 'other', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Elsewhere' },
  ])
  await db.slates.insertMany([slate('s1', 'folder'), slate('s2', 'other'), slate('s3', null)])
  await db.comments.insertMany(['s1', 's2', 's3'].map((id) => ({ _id: `c-${id}`, slateId: id, nodeId: 'n1', text: 'private words', createdByUserId: 'mate', timestamp: 1, resolved: false })))
})

const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const said = async (promise) => { try { return { ok: await promise } } catch (error) { return { no: error.details?.status ?? error.error } } }
const post = (userId, key, more = {}) => meteor.call('comments.add', as(userId), { shareId: 'share-s1', noteId: 'n1', text: 'By the link', ...more }, key ? { projectKey: key } : undefined)
const read = async (userId, key, slateId = 's1') => (await meteor.subscribe('comments', userId ? as(userId) : {}, { slateId, ...(key && { projectKey: key }) })).docs.map((d) => d._id)

test('reading: a link for commenting or editing shows the comments, to a guest and a visitor too; nobody without the key', async () => {
  for (const role of ['commenter', 'editor']) {
    const key = await link(role)
    for (const who of ['eve', 'gus', null]) {
      assert.deepEqual(await read(who, key), ['c-s1'], `${role} ${who}`)
      assert.deepEqual(await read(who, null), [], `${role} ${who} without the key`)
      assert.deepEqual(await read(who, 'x'.repeat(24)), [], 'another key')
    }
    const list = await meteor.call('comments.list', as('eve'), { shareId: 'share-s1' }, { projectKey: key })
    assert.deepEqual(list.comments.map((c) => c.text), ['private words'])
    assert.deepEqual(await said(meteor.call('comments.list', as('eve'), { shareId: 'share-s1' })), { no: 404 })
  }
})

test('a link for viewing opens the slate and none of its comments; who may read them by their own right still does', async () => {
  const key = await link('viewer')
  for (const who of ['eve', 'gus', null]) {
    assert.equal((await getSlatesForUser({ shareId: 'share-s1', projectKey: key }, who && await Meteor.users.findOneAsync(who)))?.accessLevel, 'READ', `${who} opens the slate`)
    assert.deepEqual(await read(who, key), [], `${who} sees no comment`)
  }
  const list = (who) => said(meteor.call('comments.list', as(who), { shareId: 'share-s1' }, { projectKey: key }))
  assert.deepEqual(await list('eve'), { no: 403 })
  // the owner, a team mate invited to view, and a slate whose own sharing lets them read
  assert.deepEqual(await read('owner', key), ['c-s1'])
  await projectsCore.share(owner, 'drive', { userId: 'mate', role: 'viewer' })
  assert.deepEqual(await read('mate', key), ['c-s1'])
  assert.equal((await list('mate')).ok?.comments.length, 1)
  await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPrivate': false, 'options.isUnlisted': true } })
  await db.slateAccess.insertOne({ _id: 'g1', slateId: 's1', type: 'unlisted', userId: null, accessKey: 'AAAA1111', slateAccessPermissionId: 'READ' })
  assert.deepEqual(await read('eve', key), ['c-s1'], 'a single slate\'s own link is as it was')
})

test('someone with no session is told by the page that an account is all they need, on a link that lets one comment', async () => {
  const open = async (who, key) => Boolean((await getSlatesForUser({ shareId: 'share-s1', projectKey: key }, who && await Meteor.users.findOneAsync(who)))?.accountMayComment)
  for (const [role, may] of [['viewer', false], ['commenter', true], ['editor', true]]) {
    const key = await link(role)
    assert.equal(await open(null, key), may, role)
    assert.equal(await open('eve', key), false, 'someone signed in has their role already')
  }
})

test('the page is told when a link keeps the comments from someone, and only then', async () => {
  const hidden = async (who, key) => Boolean((await getSlatesForUser({ shareId: 'share-s1', projectKey: key }, who && await Meteor.users.findOneAsync(who)))?.commentsHidden)
  await projectsCore.share(owner, 'drive', { userId: 'mate', role: 'viewer' })
  for (const [role, kept] of [['viewer', true], ['commenter', false], ['editor', false]]) {
    const key = await link(role)
    for (const who of ['eve', 'gus', null]) assert.equal(await hidden(who, key), kept, `${role} ${who}`)
    assert.equal(await hidden('mate', key), false, `${role}: a role of their own reads them`)
    assert.equal(await hidden('mate', null), false)
  }
})

test('a link for commenting gives nothing to someone who may not open the slate: a teacher off the roster of its class', async () => {
  const key = await link('commenter')
  assert.deepEqual(await read('eve', key), ['c-s1'])
  await db.rosterConnections.insertOne({ _id: 'r1', source: 'csv', scope: 'district', ownerUserId: 'district' })
  await db.rosterIdentities.insertOne({ _id: 'i1', connectionId: 'r1', externalId: 't1', userId: 'eve', role: 'teacher', archivedAt: new Date() })
  await db.rosterClasses.insertOne({ _id: 'k1', connectionId: 'r1', teacherUserId: 'eve', coTeacherIds: [], projectId: 'drive', orgId: 'A' })
  assert.equal((await getSlatesForUser({ shareId: 'share-s1', projectKey: key }, await Meteor.users.findOneAsync('eve')))?.accessLevel, undefined)
  assert.deepEqual(await read('eve', key), [])
  assert.deepEqual(await said(meteor.call('comments.list', as('eve'), { shareId: 'share-s1' }, { projectKey: key })), { no: 404 })
})

test('posting: an account comments by a comment link and by an edit link, never by a view link; a guest never', async () => {
  for (const [role, eve] of [['viewer', { no: 403 }], ['commenter', 'posts'], ['editor', 'posts']]) {
    const key = await link(role)
    const done = await said(post('eve', key))
    if (eve === 'posts') assert.equal(done.ok?.author, 'eve', role)
    else assert.deepEqual(done, eve, role)
    assert.deepEqual(await said(post('eve', null)), { no: 404 }, 'without the key')
    assert.deepEqual(await said(post('gus', key)), { no: 403 }, 'a guest needs an account')
  }
})

test('only that project: the key opens no comment of another project, or of a slate in none', async () => {
  const key = await link('editor')
  for (const id of ['s2', 's3']) {
    assert.deepEqual(await read('eve', key, id), [])
    assert.deepEqual(await said(post('eve', key, { shareId: `share-${id}` })), { no: 404 })
    assert.deepEqual(await said(meteor.call('comments.list', as('eve'), { shareId: `share-${id}` }, { projectKey: key })), { no: 404 })
    assert.deepEqual(await said(meteor.call('comments.removeForDeletedNote', as('eve'), { slateId: id, nodeId: 'n1', projectKey: key })), { no: 403 })
  }
  assert.equal(await db.comments.countDocuments({}), 3)
})

test('a lowered, renewed or switched-off link stops at the next call: posting, changing, resolving, reading', async () => {
  const key = await link('commenter')
  const { commentId } = await post('eve', key)
  const change = (text) => said(meteor.call('comments.saveOwn', as('eve'), { commentId, text, projectKey: key }))
  const resolve = () => said(meteor.call('comments.resolve', as('eve'), { shareId: 'share-s1', noteId: 'n1' }, { projectKey: key }))
  assert.deepEqual(await change('Changed'), { ok: 1 })
  assert.equal((await resolve()).ok?.comments, 2)
  await link('viewer')
  assert.deepEqual([await said(post('eve', key)), await change('Later'), await resolve()], [{ no: 403 }, { no: 403 }, { no: 403 }])
  assert.deepEqual(await read('eve', key), [], 'a view link shows none')
  const fresh = await link('commenter', 'drive', { rotate: true })
  assert.notEqual(fresh, key)
  assert.deepEqual([await said(post('eve', key)), await change('Later'), await read('eve', key)], [{ no: 404 }, { no: 403 }, []], 'the old key')
  await link('none')
  assert.deepEqual([await said(post('eve', fresh)), await read('eve', fresh)], [{ no: 404 }, []], 'switched off')
  assert.equal((await db.comments.findOne({ _id: commentId })).text, 'Changed')
})

// A drawer left open. The stand-in database gives no notices by itself: heard() is the notice of the slate's mark, given only
// when the slate was really marked since (at once, and again at most once a second); pass() is the regular pass half a minute on, with every notice lost.
let ahead = 0
const now = Date.now
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const markOf = async () => (await db.slates.findOne({ _id: 's1' })).sharingRevision
const drawers = []
afterEach(() => { Date.now = now; for (const close of drawers.splice(0)) close() })
after(() => { regularPass.stop() })
async function opened(userId, key, whileOpening = null) {
  Date.now = () => now() + ahead
  const told = []
  const find = Slates.find
  Slates.find = function watched(...args) {
    const cursor = find.apply(this, args)
    cursor.observeChangesAsync = async (callbacks) => { told.push(callbacks.changed); await whileOpening?.(); return { stop() {} } }
    return cursor
  }
  const state = { stopped: false }
  const close = []
  try {
    await meteor.publications.get('comments').call({ ...as(userId), ready() {}, added() {}, changed() {}, removed() {}, onStop: (fn) => close.push(fn), stop() { state.stopped = true } }, { slateId: 's1', ...(key && { projectKey: key }) })
  } finally { Slates.find = find }
  drawers.push(() => close.forEach((fn) => fn()))
  let mark = await markOf()
  state.heard = async () => {
    const marked = await markOf()
    if (marked !== mark) for (const changed of told) changed('s1', { sharingRevision: marked })
    mark = marked
    for (const until = now() + MARK_REST_MS + 100; !state.stopped && now() < until;) await wait(10)
    return state.stopped
  }
  state.pass = async () => { ahead += 31_000; await regularPass.look(); await wait(10); return state.stopped }
  await wait(330) // feeds that open together are read together, a moment later
  return state
}

for (const way of ['heard', 'pass']) {
  const when = way === 'heard' ? 'at once' : 'at the next regular pass, when no notice came'
  test(`a drawer left open: its comments stop ${when} once the link is lowered to viewing, renewed or switched off, and go on otherwise`, async () => {
    for (const who of ['eve', 'gus', null]) {
      const key = await link('editor')
      const still = await opened(who, key)
      await link('commenter')
      assert.equal(await still[way](), false, `${who}: a link for commenting still shows them`)
      await link('viewer')
      assert.equal(await still[way](), true, `${who}: lowered to viewing`)
      const renewed = await opened(who, await link('commenter'))
      const fresh = await link('commenter', 'drive', { rotate: true })
      assert.equal(await renewed[way](), true, `${who}: renewed`)
      const off = await opened(who, fresh)
      await link('none')
      assert.equal(await off[way](), true, `${who}: switched off`)
    }
  })

  test(`the same ${when} for someone at the slate's own address, by the link they opened before`, async () => {
    const come = async () => { await meteor.call('slates.open', as('eve'), { shareId: 'share-s1', projectKey: await link('commenter') }) }
    await come()
    const lowered = await opened('eve', null)
    await db.slates.updateOne({ _id: 's1' }, { $inc: { sharingRevision: 1 } })
    assert.equal(await lowered[way](), false, 'the slate was marked for something else: they stay')
    await link('viewer')
    assert.equal(await lowered[way](), true, 'lowered to viewing')
    await come()
    const off = await opened('eve', null)
    await link('none')
    assert.equal(await off[way](), true, 'switched off')
  })
}

test('the project\'s link is heard by itself too: a drawer opened by it stops at once, before the slate\'s mark is heard', async () => {
  const state = await opened('eve', await link('commenter'))
  await link('viewer')
  await meteor.observed() // (the slate's own notice is not among these: opened() keeps it)
  assert.equal(state.stopped, true)
})

test('a link switched off just as the drawer opens, before anything watches it, shows no more either', async () => {
  const key = await link('commenter')
  const state = await opened('eve', key, () => link('none'))
  assert.equal(state.stopped, true, 'asked once more as it opens, with no notice and no pass')
  const kept = await opened('eve', await link('commenter'))
  assert.equal(kept.stopped, false)
})

test('names and the link are asked together: by a project\'s link names read as outside the team, follow a change of team, and end with the link', async () => {
  await db.users.insertOne({ _id: 'hush', orgId: 'A', emails: [{ address: 'hush.hush@x.example' }] })
  await db.comments.insertOne({ _id: 'c-hush', slateId: 's1', nodeId: 'n1', text: 'more', createdByUserId: 'hush', createdByUserName: 'hush.hush', timestamp: 2 })
  const { page, stop } = await meteor.subscribe('comments', as('eve'), { slateId: 's1', projectKey: await link('commenter') })
  await meteor.notice()
  const name = () => page.get('c-hush')?.createdByUserName
  assert.equal(name(), 'Teammate')
  await db.users.updateOne({ _id: 'eve' }, { $set: { teams: [{ orgId: 'B', via: 'invite' }, { orgId: 'A', via: 'invite' }] } })
  await meteor.notice()
  assert.equal(name(), 'hush.hush', 'in the team now')
  await db.users.updateOne({ _id: 'eve' }, { $set: { teams: [{ orgId: 'B', via: 'invite' }] } })
  await meteor.notice()
  assert.equal(name(), 'Teammate', 'out again, the link still lets them read')
  await link('viewer')
  await meteor.notice()
  await wait(30)
  await db.comments.insertOne({ _id: 'c-late', slateId: 's1', nodeId: 'n1', text: 'after', createdByUserId: 'hush', createdByUserName: 'hush.hush', timestamp: 3 })
  await meteor.notice()
  assert.deepEqual([...page.keys()], [], 'the link was lowered to viewing: the comments are gone, and no more are sent')
  stop()
})

test('your own comment is yours to change and remove by the link; nobody else\'s, and no other field', async () => {
  const key = await link('commenter')
  const { commentId } = await post('eve', key)
  await meteor.call('comments.saveOwn', as('eve'), { commentId, text: '  New words ', mentionedTeamMembers: ['bob'], projectKey: key })
  const row = await db.comments.findOne({ _id: commentId })
  assert.deepEqual([row.text, row.mentionedTeamMembers, row.resolved, row.createdByUserId], ['New words', ['bob'], false, 'eve'])
  assert.deepEqual(await said(meteor.call('comments.saveOwn', as('eve'), { commentId: 'c-s1', text: 'Mine now', projectKey: key })), { no: 403 })
  assert.deepEqual(await said(meteor.call('comments.saveOwn', as('eve'), { commentId, text: '   ', projectKey: key })), { no: 400 })
  assert.deepEqual(await said(meteor.call('comments.saveOwn', as('eve'), { commentId, text: 'x'.repeat(4001), projectKey: key })), { no: 400 })
  await assert.rejects(meteor.call('comments.saveOwn', as('eve'), { commentId, slateId: 's2', projectKey: key }))
  assert.deepEqual(await said(meteor.call('comments.remove', as('eve'), { shareId: 'share-s1', commentId: 'c-s1' }, { projectKey: key })), { no: 403 })
  assert.equal((await said(meteor.call('comments.remove', as('eve'), { shareId: 'share-s1', commentId }, { projectKey: key }))).ok?.removed, true)
})

test('a comment note deleted by someone editing by the link takes its comments along; a commenter\'s cannot', async () => {
  const cascade = (userId, key) => said(meteor.call('comments.removeForDeletedNote', as(userId), { slateId: 's1', nodeId: 'n1', ...(key && { projectKey: key }) }))
  assert.deepEqual(await cascade('eve', await link('commenter')), { no: 403 })
  const key = await link('editor')
  assert.deepEqual(await cascade('eve', null), { no: 403 })
  assert.equal((await cascade('eve', key)).ok?.removeComments, 1)
})

test('mentions reach only people who may read the slate\'s comments, also from someone with a right of their own; the message holds no key', async () => {
  const key = await link('commenter')
  const { commentId } = await post('eve', key)
  const named = async (ids) => {
    await meteor.call('comments.saveOwn', as('eve'), { commentId, mentionedTeamMembers: ids, projectKey: key })
    const { missed } = await meteor.call('messages.recreateMessagesForComment', as('eve'), { commentId, text: 'Look', projectKey: key })
    assert.deepEqual(missed, [], 'she may see no list of a team here')
    return (await db.messages.find({ commentId }).toArray()).map((m) => m.userId).sort()
  }
  // bob is on eve's team but cannot open the slate: its name and the words are not sent to him
  assert.deepEqual(await named(['bob', 'owner']), ['owner'])
  assert.equal(await meteor.call('messages.recreateMessagesForComment', as('eve'), { commentId, text: 'Look' }), null, 'without the key nobody is told')
  assert.doesNotMatch(JSON.stringify(await db.messages.find({}).toArray()), new RegExp(key))
  // the team's own names stay the team's: they are not published to someone here by the link
  assert.deepEqual((await meteor.subscribe('orgUsersForGuest', as('eve'), { slateId: 's1', orgId: 'A', projectKey: key })).docs, [])
  // on a slate shared with her by name too: a teammate who cannot open it is not told, and she reads so
  await projectsCore.share(owner, 'drive', { userId: 'eve', role: 'commenter' })
  assert.deepEqual(await named(['bob', 'owner']), ['owner'])
  await db.permissions.insertOne({ _id: 'p2', userId: 'eve', orgId: 'B', claimId: 'canViewUsers' })
  const tell = () => meteor.call('messages.recreateMessagesForComment', as('eve'), { commentId, text: 'Look' })
  assert.deepEqual(await tell(), { missed: ['bob'] })
  // bob opened it by the project's link: with a link for commenting he is told, with one for viewing he is not
  await meteor.call('slates.open', as('bob'), { shareId: 'share-s1', projectKey: key })
  assert.deepEqual(await tell(), { missed: [] })
  const bell = async () => (await meteor.subscribe('messages', as('bob'), { types: ['system'] })).docs.map((m) => m.text)
  assert.deepEqual(await bell(), ['[Plan s1] from eve: Look'])
  assert.equal(await meteor.call('users.getSlateAccessUrl', as('bob'), { slateId: 's1' }), '/canvas/share-s1', 'the bell opens it, and hands out no key')
  await link('viewer')
  assert.deepEqual(await bell(), [], 'read later: not once he may no longer read the comments')
  assert.deepEqual(await tell(), { missed: ['bob'] })
})

test('the Slatebox agent is not asked by the link alone: the comment stays and says so', async () => {
  const asked = []
  const before = deps.agentTasks
  deps.agentTasks = { store: { create: async (task) => { asked.push(task); return { _id: 't1' } } }, labelOf: async () => 'Eve' }
  try {
    const key = await link('editor')
    const done = await post('eve', key, { text: '@Slatebox tidy this up' })
    assert.match(done.agentNote, /does not work through a project's link yet/)
    assert.equal(asked.length, 0)
    await projectsCore.share(owner, 'drive', { userId: 'eve', role: 'editor' })
    assert.equal((await post('eve', key, { text: '@Slatebox tidy this up' })).agentTask, 't1')
  } finally { deps.agentTasks = before }
})

test('the key is stored nowhere: not with the comment, in the activity log or in a retry\'s record', async () => {
  const key = await link('commenter')
  await meteor.call('comments.add', as('eve'), { shareId: 'share-s1', noteId: 'n1', text: 'Once' }, { projectKey: key, idempotencyKey: 'again-1' })
  await post('eve', key)
  assert.deepEqual(await said(post('eve', key, { projectKey: key })), { no: 400 }, 'it is no input of the action')
  const kept = {}
  for (const name of ['comments', 'messages', 'slates', 'users', 'auditEvents', 'apiIdempotencyRecords']) kept[name] = await db[name].find({}).toArray()
  for (const name of ['comments', 'auditEvents', 'apiIdempotencyRecords']) assert.ok(kept[name].length, `${name} holds what this call left`)
  assert.doesNotMatch(JSON.stringify(kept), new RegExp(key))
})
