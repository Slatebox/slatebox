// What each client may subscribe to (web/app/server/publications.js), run as Meteor runs a publication:
// a stranger's subscription to a private slate's comments, chat, live edits, agent runs or transcripts
// yields nothing (2026-12-11 audit C4/T3). Each guard has a mutation in meteor-mutations.test.mjs that
// must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

// sharp's native build is not needed to publish anything; the publications these files add are not the ones under test
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
for (const key of ['server/presence/publication', 'server/agents/suggestions-publication', 'server/learn/in-flight']) meteor.mock(key, {})
await import('../web/app/server/publications.js')
const { db } = meteor

const PRIVATE = { _id: 'slate-p', shareId: 'share-p', userId: 'owner', orgId: 'team1', options: { name: 'Private plan', isPrivate: true } }
const OPEN = { _id: 'slate-o', shareId: 'share-o', userId: 'owner', options: { name: 'Public plan', isPublic: true } }

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'owner', orgId: 'team1' },
    { _id: 'reader', orgId: 'team1' },
    { _id: 'stranger', orgId: 'team2' },
  ])
  await db.slates.insertMany([PRIVATE, OPEN])
  await db.slateAccess.insertMany([
    { _id: 'private_reader', slateId: 'slate-p', type: 'private', userId: 'reader', owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-r' },
    { _id: 'other_grant', slateId: 'slate-x', type: 'private', userId: 'someone', owningUserId: 'someone-else', slateAccessPermissionId: 'EDIT', accessKey: 'k-x' },
  ])
  await db.comments.insertMany([
    { _id: 'c1', slateId: 'slate-p', nodeId: 'n1', text: 'secret note', timestamp: 1 },
    { _id: 'c2', slateId: 'slate-o', nodeId: 'n1', text: 'open note', timestamp: 2 },
  ])
  await db.messages.insertMany([
    { _id: 'm1', type: 'chat', slateShareId: 'share-p', userId: 'owner', text: 'private chat', timestamp: 1 },
    { _id: 'm2', type: 'system', userId: 'owner', text: 'owner system message', timestamp: 2 },
    { _id: 'm3', type: 'ai', userId: 'owner', text: 'owner agent message', timestamp: 3 },
  ])
  await db.collaboration.insertMany([
    { _id: 'e1', slateId: 'share-p', instanceId: 'tab-a', dated: 10, pkg: { type: 'onNodeMoved' } },
    { _id: 'e2', slateId: 'share-o', instanceId: 'tab-a', dated: 10, pkg: { type: 'onNodeMoved' } },
  ])
  await db.slateOperationRuns.insertMany([
    { _id: 'r1', slateShareId: 'share-p', revision: 1, createdAt: 10, plan: { ops: [] }, userMessage: 'make it about our layoffs' },
    { _id: 'r2', slateShareId: 'share-o', revision: 1, createdAt: 10, plan: { ops: [] }, userMessage: 'open words' },
  ])
  await db.transcripts.insertMany([
    { _id: 't1', slateShareId: 'share-p', text: 'meeting words', timestamp: 1 },
  ])
})

const ids = (result) => result.docs.map((doc) => doc._id).sort()
const sub = (name, userId, ...args) => meteor.subscribe(name, userId ? { userId } : {}, ...args)

test('comments: a stranger and a visitor get none of a private slate\'s; the owner and whom it is shared with do', async () => {
  for (const who of ['stranger', null]) {
    const result = await sub('comments', who, { slateId: 'slate-p' })
    assert.deepEqual(ids(result), [], `${who} read private comments`)
    assert.equal(result.ready, true)
  }
  assert.deepEqual(ids(await sub('comments', 'owner', { slateId: 'slate-p' })), ['c1'])
  assert.deepEqual(ids(await sub('comments', 'reader', { slateId: 'slate-p' })), ['c1'])
  // a public slate's comments are anyone's to read
  assert.deepEqual(ids(await sub('comments', null, { slateId: 'slate-o' })), ['c2'])
})

test('messages: chat is one slate\'s, for whoever may read it; system and agent messages are the subscriber\'s own', async () => {
  assert.deepEqual(ids(await sub('messages', 'stranger', { types: ['chat'], slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['chat'], slateShareId: 'share-p' })), ['m1'])
  assert.deepEqual(ids(await sub('messages', 'reader', { types: ['chat'], slateShareId: 'share-p' })), ['m1'])
  // without a slate no chat at all
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['chat'] })), [])
  assert.deepEqual(ids(await sub('messages', 'stranger', { types: ['system', 'ai'] })), [])
  assert.deepEqual(ids(await sub('messages', 'owner', { types: ['system', 'ai'] })), ['m2', 'm3'])
})

test('collaboration: the live edits of only the slates the subscriber may read', async () => {
  assert.deepEqual(ids(await sub('collaboration', 'stranger', ['share-p', 'share-o'], ['tab-b'], 0)), ['e2'])
  assert.deepEqual(ids(await sub('collaboration', null, ['share-p'], ['tab-b'], 0)), [])
  assert.deepEqual(ids(await sub('collaboration', 'owner', ['share-p', 'share-o'], ['tab-b'], 0)), ['e1', 'e2'])
})

test('slateOperationRuns: none for a stranger; a reader is sent the edits, never the words given to the agent', async () => {
  assert.deepEqual(ids(await sub('slateOperationRuns', 'stranger', 'share-p', 0)), [])
  assert.deepEqual(ids(await sub('slateOperationRuns', null, 'share-p', 0)), [])
  const reading = await sub('slateOperationRuns', 'reader', 'share-p', 0)
  assert.deepEqual(ids(reading), ['r1'])
  assert.equal(reading.docs[0].userMessage, undefined)
  const owning = await sub('slateOperationRuns', 'owner', 'share-p', 0)
  assert.equal(owning.docs[0].userMessage, 'make it about our layoffs')
  // on a public slate a visitor gets the edits and still not the words
  const visiting = await sub('slateOperationRuns', null, 'share-o', 0)
  assert.deepEqual(ids(visiting), ['r2'])
  assert.equal(visiting.docs[0].userMessage, undefined)
})

test('transcripts: a private slate\'s meeting transcript is for whom the slate is shared with', async () => {
  assert.deepEqual(ids(await sub('transcripts,', 'stranger', { slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('transcripts,', null, { slateShareId: 'share-p' })), [])
  assert.deepEqual(ids(await sub('transcripts,', 'reader', { slateShareId: 'share-p' })), ['t1'])
})

test('slateAccess: a person is sent only the grants they hold or gave', async () => {
  assert.deepEqual(ids(await sub('slateAccess', 'stranger')), [])
  assert.deepEqual(ids(await sub('slateAccess', 'reader')), ['private_reader'])
  assert.deepEqual(ids(await sub('slateAccess', 'owner')), ['private_reader'])
  assert.deepEqual(ids(await sub('slateAccess', null)), [])
})

test('shareableSlate: only the subscriber\'s own slate', async () => {
  assert.deepEqual(ids(await sub('shareableSlate', 'stranger', 'slate-p')), [])
  assert.deepEqual(ids(await sub('shareableSlate', 'reader', 'slate-p')), [])
  assert.deepEqual(ids(await sub('shareableSlate', 'owner', 'slate-p')), ['slate-p'])
})

// edges A3 (2026-12-13, security): an agent request's rows (its prompts and answers) were sent to any signed-in
// person holding the aid. Now only to their owner, or to whoever may read the slate the rows belong to.
test('aiContent: person B subscribing with A\'s aid gets nothing; the owner and the slate\'s readers get the rows', async () => {
  await db.aiContent.insertMany([
    { _id: 'a1', aid: 'aid-private', userId: 'owner', slateShareId: 'share-p', aiDerived: true, prompt: { role: 'user', content: 'our layoffs plan' } },
    { _id: 'a2', aid: 'aid-private', userId: 'owner', slateShareId: 'share-p', humanDerived: true, prompt: { role: 'user', content: 'more' } },
    { _id: 'a3', aid: 'aid-unsaved', userId: 'owner', prompt: { role: 'user', content: 'no slate yet' } },
    { _id: 'a4', aid: 'aid-open', userId: 'owner', slateShareId: 'share-o', aiDerived: true, prompt: { role: 'user', content: 'open words' } },
  ])
  for (const aid of ['aid-private', 'aid-unsaved']) {
    assert.deepEqual(ids(await sub('aiContent', 'stranger', aid)), [], `stranger read ${aid}`)
    assert.deepEqual(ids(await sub('aiContent', 'stranger', aid, true)), [], `stranger read ${aid} (conversation)`)
  }
  assert.deepEqual(ids(await sub('aiContent', null, 'aid-private')), [])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-private')), ['a1', 'a2'])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-private', true)), ['a1'])
  assert.deepEqual(ids(await sub('aiContent', 'owner', 'aid-unsaved')), ['a3'])
  // whom the private slate is shared with reads its rows; a row with no slate stays its owner's
  assert.deepEqual(ids(await sub('aiContent', 'reader', 'aid-private')), ['a1', 'a2'])
  assert.deepEqual(ids(await sub('aiContent', 'reader', 'aid-unsaved')), [])
  // a public slate's rows are anyone's who may read it
  assert.deepEqual(ids(await sub('aiContent', 'stranger', 'aid-open')), ['a4'])
  assert.deepEqual(ids(await sub('aiContent', 'stranger', { $ne: null })), [], 'an aid is a string')
})
