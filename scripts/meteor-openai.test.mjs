// The agent methods' permission guards (web/app/server/methods/openai.js), run as Meteor runs them: who may
// ask the agent to change a slate, continue a conversation, hand it files, remove its rows and read a slate's
// first prompt (2026-12-11 audit C4: the file was pinned as text). The model is never called: req and
// processConversation are stand-ins that record whether a request got that far. Each guard has a mutation in
// meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const reached = { req: [], processConversation: [] }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/methods/ai/req', {
  default: async (opts) => {
    reached.req.push(opts)
    return { abort: true, abortMessage: 'stand-in model: no answer' }
  },
})
meteor.mock('server/methods/ai/processConversation', {
  default: async (opts) => { reached.processConversation.push(opts); return true },
})
await import('../web/app/server/methods/openai.js')
const { db, Meteor } = meteor

beforeEach(async () => {
  meteor.resetDb()
  reached.req.length = 0
  reached.processConversation.length = 0
  await db.users.insertMany([
    { _id: 'owner', orgId: 'team1' },
    { _id: 'editor', orgId: 'team1' },
    { _id: 'viewer', orgId: 'team1' },
    { _id: 'stranger', orgId: 'team2' },
  ])
  await db.slates.insertMany([
    { _id: 'slate-p', shareId: 'share-p', userId: 'owner', orgId: 'team1', options: { name: 'Private', isPrivate: true } },
    // public, and shared with everyone to view only
    { _id: 'slate-v', shareId: 'share-v', userId: 'owner', options: { name: 'Public to view', isPublic: true } },
  ])
  await db.slateAccess.insertMany([
    { _id: 'private_editor', slateId: 'slate-p', type: 'private', userId: 'editor', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k-e' },
    { _id: 'private_viewer', slateId: 'slate-p', type: 'private', userId: 'viewer', owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-v' },
    { _id: 'slate-v', slateId: 'slate-v', type: 'public', owningUserId: 'owner', slateAccessPermissionId: 'READ', accessKey: 'k-pub' },
  ])
  await db.aiContent.insertMany([
    // the first prompt of the private slate, and a conversation of the owner's on it
    { _id: 'coord-p', aid: 'aid-p', userId: 'owner', slateShareId: 'share-p', role: 'coordinator', state: 'pending', fullPrompt: [{ role: 'system', content: 's' }, { role: 'user', content: JSON.stringify({ mainPrompt: 'our private launch plan' }) }] },
    { _id: 'row-owner', aid: 'aid-owner', userId: 'owner', slateShareId: 'share-p', role: 'node', text: 'owner row' },
  ])
})

const call = (name, userId, ...args) => meteor.call(name, userId ? { userId } : {}, ...args)
const failsWith = (code) => (error) => error?.error === code
// openai.chat answers a refusal on a slate as the meter's refusals are answered (metered(): { abort, abortMessage })
// and throws one with no slate.
async function refused(promise, code, words) {
  let answer
  try { answer = await promise } catch (error) { assert.equal(error?.error, code); return }
  assert.equal(answer?.abort, true, `not refused: ${JSON.stringify(answer)?.slice(0, 200)}`)
  assert.match(answer.abortMessage, words)
}
const chatMessages = (shareId) => db.messages.find({ slateShareId: shareId }).toArray()
const SLATE = { nodes: [{ id: 'n1', text: 'Kickoff' }] }

test('openai.routeSlateMessage: only someone who may edit the slate asks the agent to change it', async () => {
  for (const [who, shareId] of [['stranger', 'share-p'], ['viewer', 'share-p'], [null, 'share-p'], ['stranger', 'share-v']]) {
    await assert.rejects(call('openai.routeSlateMessage', who, { shareId, userMessage: 'delete every note', currentSlate: SLATE }), failsWith('not-authorized'), `${who} on ${shareId}`)
  }
  assert.equal(reached.req.length, 0)
  assert.deepEqual(await chatMessages('share-v'), [])
  // the owner and an editor get through to the agent
  for (const who of ['owner', 'editor']) await call('openai.routeSlateMessage', who, { shareId: 'share-p', userMessage: 'add a note', currentSlate: SLATE }).catch(() => {})
  assert.equal(reached.req.length, 2)
})

test('openai.routeSlateMessage: a public slate shared to edit still lets any signed-in person ask the agent', async () => {
  await db.slates.insertOne({ _id: 'slate-e', shareId: 'share-e', userId: 'owner', options: { name: 'Public to edit', isPublic: true } })
  await db.slateAccess.insertOne({ _id: 'slate-e', slateId: 'slate-e', type: 'public', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k-pub-e' })
  await call('openai.routeSlateMessage', 'stranger', { shareId: 'share-e', userMessage: 'add a note', currentSlate: SLATE })
  assert.equal(reached.req.length, 1)
})

test('openai.operationCompleted: only someone who may edit the slate reports an agent change done', async () => {
  for (const [who, shareId] of [['stranger', 'share-p'], ['viewer', 'share-p'], ['stranger', 'share-v']]) {
    await assert.rejects(call('openai.operationCompleted', who, { shareId, operationRequestId: 'op-1' }), failsWith('not-authorized'), `${who} on ${shareId}`)
  }
  // the owner gets past the guard to the request check (no such request is waiting)
  await assert.rejects(call('openai.operationCompleted', 'owner', { shareId: 'share-p', operationRequestId: 'op-1' }), failsWith('invalid-operation-completion'))
  assert.deepEqual(await chatMessages('share-v'), [])
})

test('openai.chat: a conversation runs only on a slate the caller may edit', async () => {
  for (const [who, shareId] of [['stranger', 'share-p'], ['viewer', 'share-p'], ['stranger', 'share-v']]) {
    await refused(call('openai.chat', who, { content: 'summarize this slate', shareId }), 'slate-denied', /permission to change this slate/)
    await refused(call('openai.chat', who, { content: 'summarize this slate', shareId, processImmediately: true }), 'slate-denied', /permission to change this slate/)
  }
  assert.equal(reached.req.length + reached.processConversation.length, 0)
  // and nothing is posted to a chat they may not write in
  assert.deepEqual(await chatMessages('share-p'), [])
  assert.deepEqual(await chatMessages('share-v'), [])
  // the owner gets past the guard (a one-off request goes straight to the model)
  await call('openai.chat', 'owner', { content: 'summarize this slate', shareId: 'share-p', processImmediately: true }).catch(() => {})
  assert.equal(reached.req.length, 1)
})

test('openai.chat: the conversation runs as the signed-in person, whatever the request says', async () => {
  await call('openai.chat', 'owner', { content: ['plan our offsite'], shareId: 'share-p', userId: 'stranger', orgId: 'team2', errorChecks: [] })
  assert.equal(reached.processConversation.length, 1)
  const [opts] = reached.processConversation
  assert.deepEqual([opts.userId, opts.orgId, opts.shareId], ['owner', 'team1', 'share-p'])
})

test('openai.chat: a conversation continues only for its own person or its own slate', async () => {
  // the stranger's own slate, naming the owner's conversation
  await db.slates.insertOne({ _id: 'slate-s', shareId: 'share-s', userId: 'stranger', options: { isPrivate: true } })
  await refused(call('openai.chat', 'stranger', { content: 'go on', shareId: 'share-s', aid: 'aid-owner' }), 'conversation-denied', /belongs to another slate/)
  await refused(call('openai.chat', 'stranger', { content: 'go on', aid: 'aid-owner' }), 'conversation-denied', /belongs to another slate/)
  assert.equal(reached.req.length + reached.processConversation.length, 0)
})

test('openai.chat: only files uploaded to Slatebox are read in a conversation', async () => {
  const outside = [{ url: 'http://169.254.169.254/latest/meta-data/', docType: 'text/plain' }]
  await refused(call('openai.chat', 'owner', { content: 'read this', shareId: 'share-p', isConversation: { uploadedDocs: outside } }), 'documents-denied', /Only files uploaded to Slatebox/)
  const lookalike = [{ url: `${Meteor.absoluteUrl('files')}.evil.example/x.txt`, docType: 'text/plain' }]
  await refused(call('openai.chat', 'owner', { content: 'read this', isConversation: { uploadedDocs: lookalike } }), 'documents-denied', /Only files uploaded to Slatebox/)
  assert.equal(reached.req.length + reached.processConversation.length, 0)
})

test('openai.deleteAIContent: a person removes only their own rows', async () => {
  assert.equal(await call('openai.deleteAIContent', 'stranger', { _id: 'row-owner' }), false)
  assert.equal(await call('openai.deleteAIContent', null, { _id: 'row-owner' }), false)
  assert.ok(await db.aiContent.findOne({ _id: 'row-owner' }))
  assert.equal(await call('openai.deleteAIContent', 'owner', { _id: 'row-owner' }), true)
  assert.equal(await db.aiContent.findOne({ _id: 'row-owner' }), null)
})

test('openai.fetchOriginalPrompt: a slate\'s first prompt is for whoever may read the slate', async () => {
  assert.deepEqual(await call('openai.fetchOriginalPrompt', 'stranger', 'share-p'), { empty: true })
  assert.deepEqual(await call('openai.fetchOriginalPrompt', null, 'share-p'), { empty: true })
  assert.equal(await call('openai.fetchOriginalPrompt', 'viewer', 'share-p'), 'our private launch plan')
  assert.equal(await call('openai.fetchOriginalPrompt', 'owner', 'share-p'), 'our private launch plan')
})
