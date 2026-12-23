// One rule for every door of a slate: a project's link gives a page what the same kind of link on the slate itself gives.
// Each door is asked twice, on a slate shared by its own link and on one opened by its project's link, and answers alike.
// Before the link is opened, after it is switched off, and for work without the page, the project's slate answers nothing.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-same-as-slate.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/slates.js')
const { registry } = await import('../web/app/server/actions/mount.js')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { principalFromUser } = await import('../web/app/server/actions/principal.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Meteor, db } = meteor
const SCOPES = ['slates:read', 'slates:write', 'slates:delete']
Meteor.methods(ddpMethodsFor(registry, registry.list().filter(({ id }) => /^(walkthroughs|learn)\.|^slates\.copy$/.test(id)), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: SCOPES,
}))

const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const DECK = { name: 'Talk', viewpoints: [{ nodeIds: ['n1'], narrative: 'Hello', duration: 5 }] }
const DOORS = [
  ['slates.copy', {}],
  ['walkthroughs.list', {}],
  ['walkthroughs.get', { id: 'walk' }],
  ['walkthroughs.audio', { id: 'walk', index: 0 }],
  ['walkthroughs.start', { deck: DECK, type: 'audio/webm' }],
  ['walkthroughs.delete', { id: 'walk' }],
  ['learn.attempts', {}],
  ['learn.getKey', {}],
]
const PERMISSION = { viewer: 'READ', commenter: 'COMMENT', editor: 'EDIT' }

// a walkthrough the owner recorded, with its sound
async function recorded(slateId) {
  const id = `walk${slateId}`
  await db.slateWalkthroughs.updateOne({ _id: id }, { $set: { slateId, shareId: `share-${slateId}`, userId: 'owner', by: 'Ada', title: 'Tour', status: 'ready', type: 'audio/webm', parts: 1, seconds: 3, bytes: 3, deck: DECK, steps: [{ index: 0, at: 0 }], transcript: { state: 'none', segments: [] }, chapters: [], summary: '', createdAt: 1 } }, { upsert: true })
  await db.slateWalkthroughAudio.updateOne({ _id: `${id}:0` }, { $set: { walkthroughId: id, index: 0, bytes: 3, data: Buffer.from('abc') } }, { upsert: true })
}

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true }), member('eve', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
  const slate = (id, more, options) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: [note('n1')], ...more, options: { id, name: 'Plan', ...options } })
  await db.slates.insertMany([slate('inProject', { projectId: 'drive' }, { isPrivate: true }), slate('alone', {}, { isUnlisted: true })])
  for (const id of ['inProject', 'alone']) await recorded(id)
})
async function link(role) {
  await projectsCore.share(owner, 'drive', { link: role })
  return (await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' }))?.accessKey ?? null
}
/** What a door answers, without what names the slate or the moment: the shape of a yes, or the refusal's code and words. */
async function answer(userId, id, input, slateId) {
  if (input.id) input = { ...input, id: `${input.id}${slateId}` }
  try { return { yes: Object.keys(await meteor.call(id, as(userId), { shareId: `share-${slateId}`, ...input })).sort() } }
  catch (error) { return { no: error.error, said: error.reason } }
}
const closed = async (userId) => { for (const [id, input] of DOORS) assert.equal((await answer(userId, id, input, 'inProject')).no, 'not_found', `${userId} ${id}`) }

for (const role of ['viewer', 'commenter', 'editor']) {
  test(`a ${role} link: every door answers as the slate's own ${role} link does`, async () => {
    await db.slateAccess.insertOne({ _id: 'own', slateId: 'alone', type: 'unlisted', userId: null, accessKey: 'share-alone', slateAccessPermissionId: PERMISSION[role] })
    const key = await link(role)
    for (const who of ['eve', 'gus']) {
      await closed(who)
      await meteor.call('slates.open', as(who), { shareId: 'share-inProject', projectKey: key })
      for (const [id, input] of DOORS) {
        assert.deepEqual(await answer(who, id, input, 'inProject'), await answer(who, id, input, 'alone'), `${who} ${id}`)
        for (const each of ['inProject', 'alone']) await recorded(each) // (an editor just deleted it)
      }
    }
    const eve = principalFromUser(await Meteor.users.findOneAsync('eve'), SCOPES)
    for (const [id, input] of DOORS) await assert.rejects(registry.run(eve, id, { shareId: 'share-inProject', ...input }), (error) => error.code === 'not_found', `without the page: ${id}`)
    await link('none')
    for (const who of ['eve', 'gus']) await closed(who)
  })
}
