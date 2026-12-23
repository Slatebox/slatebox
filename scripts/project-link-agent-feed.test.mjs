// What an agent saves, on a slate opened through a project's link (/canvas/<id>?p=<key>): the open page is sent the edits, by
// what the stored link gives now, asked at every start and at every change of the link.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-agent-feed.test.mjs
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { SAVED_EDIT } from '../web/app/server/common/outside-names.mjs'
import { askWhileOpen } from '../web/app/imports/api/common/slate-operation-runs.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })

await import('../web/app/server/publications.js')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Slates } = await import('../web/app/imports/api/common/models.js')
const { db } = meteor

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
  await db.slateOperationRuns.insertMany(['s1', 's2', 's3'].map((id) => ({ _id: `run-${id}`, slateShareId: `share-${id}`, revision: 3, createdAt: 10, plan: { operations: [], message: 'Mia asked her agent' }, userMessage: 'words for the agent', tokenId: 'token' })))
})

const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const read = async (userId, key, id = 's1') => (await meteor.subscribe('slateOperationRuns', userId ? as(userId) : {}, `share-${id}`, { revision: 1 }, ...(key ? [{ projectKey: key }] : []))).docs
  .map(({ _collection, ...row }) => row) // (the stand-in's own mark on rows sent one by one)
const ids = (rows) => rows.map((row) => row._id)

test('a link sends what an agent saves, to a guest and a visitor too; the words given to the agent only to who may edit', async () => {
  for (const role of ['viewer', 'commenter', 'editor']) {
    const key = await link(role)
    for (const who of ['eve', 'gus', null]) {
      const rows = await read(who, key)
      assert.deepEqual(ids(rows), ['run-s1'], `${role} ${who}`)
      const edits = role === 'editor' && who !== null
      assert.deepEqual(Object.keys(rows[0]).sort(), ['_id', 'createdAt', 'plan', 'revision', 'slateShareId', ...(edits ? ['userMessage'] : [])].sort(), `${role} ${who}`)
      assert.equal(rows[0].plan.message, SAVED_EDIT, 'the edit\'s own line stays in the team')
      assert.deepEqual(await read(who, null), [], `${role} ${who} without the key`)
      assert.deepEqual(await read(who, 'x'.repeat(24)), [], 'another key')
      assert.deepEqual([await read(who, key, 's2'), await read(who, key, 's3')], [[], []], 'another project, and none')
    }
    assert.deepEqual(await read('eve', { $ne: null }), [], 'a key is text')
  }
})

test('a link sends no more than a single slate\'s own link for viewing', async () => {
  const key = await link('viewer')
  const byProject = await read('eve', key)
  await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.isPrivate': false, 'options.isUnlisted': true } })
  await db.slateAccess.insertOne({ _id: 'g1', slateId: 's1', type: 'unlisted', userId: null, accessKey: 'AAAA1111', slateAccessPermissionId: 'READ' })
  await link('none')
  assert.deepEqual(byProject, await read('eve', null))
})

test('a link lowered, renewed or switched off counts at the next asking', async () => {
  const key = await link('editor')
  await link('viewer')
  assert.equal((await read('eve', key))[0].userMessage, undefined)
  await link('viewer', 'drive', { rotate: true })
  assert.deepEqual(await read('eve', key), [])
  const fresh = await link('viewer')
  assert.equal((await read('eve', fresh)).length, 1)
  await link('none')
  assert.deepEqual(await read('eve', fresh), [])
})

// The open page's subscription; changed() is the notice that its slate was marked (the stand-in's observers never fire by themselves).
// Ended by the server or left, everything it kept open goes, as Meteor does it.
const pages = new Set()
afterEach(() => { for (const close of pages) close() })
async function opened(userId, key) {
  const told = []
  const find = Slates.find
  Slates.find = function watched(...args) {
    const cursor = find.apply(this, args)
    cursor.observeChangesAsync = async (callbacks) => { told.push(callbacks.changed); return { stop() {} } }
    return cursor
  }
  const state = { stopped: false }
  const stops = []
  const close = () => { pages.delete(close); stops.splice(0).forEach((fn) => fn()) }
  pages.add(close)
  try {
    await meteor.publications.get('slateOperationRuns').call({ ...as(userId), ready() {}, onStop: (fn) => stops.push(fn), added() {}, changed() {}, removed() {}, stop() { state.stopped = true; close() } }, 'share-s1', { revision: 1 }, ...(key ? [{ projectKey: key }] : []))
  } finally { Slates.find = find }
  state.changed = async () => {
    for (const changed of told) changed('s1', {})
    for (let i = 0; i < 25 && !state.stopped; i += 1) await new Promise((r) => { setTimeout(r, 2) })
    return state.stopped
  }
  return state
}

test('an open page: it ends when the link gives less, and goes on while it gives the same', async () => {
  const key = await link('viewer')
  const viewing = await opened('eve', key)
  await link('commenter')
  assert.equal(await viewing.changed(), false)
  await link('none')
  assert.equal(await viewing.changed(), true, 'switched off')
  const editing = await opened('eve', await link('editor'))
  assert.equal(await editing.changed(), false)
  await link('viewer')
  assert.equal(await editing.changed(), true, 'no longer an editor: asked again, it is a reader\'s')
})

test('an editor by name who may only view from now on: the same', async () => {
  await projectsCore.share(owner, 'drive', { userId: 'mate', role: 'editor' })
  const state = await opened('mate', null)
  assert.equal(await state.changed(), false)
  await projectsCore.share(owner, 'drive', { userId: 'mate', role: 'viewer' })
  assert.equal(await state.changed(), true)
  const [row] = await read('mate', null)
  assert.deepEqual([row._id, row.userMessage], ['run-s1', undefined])
})

test('the page asks again when the server ends it, not after an error, and not once it has left', () => {
  const asked = []
  const stop = askWhileOpen((callbacks) => { const one = { callbacks, stopped: 0, stop() { one.stopped += 1; callbacks.onStop() } }; asked.push(one); return one })
  asked[0].callbacks.onStop()
  assert.equal(asked.length, 2)
  stop()
  assert.deepEqual([asked.length, asked[0].stopped, asked[1].stopped], [2, 0, 1])
  const refused = []
  askWhileOpen((callbacks) => { refused.push(callbacks); return { stop() {} } })
  refused[0].onStop(new Error('unavailable'))
  assert.equal(refused.length, 1)
})
