// The agent methods' permission guards (web/app/server/methods/openai.js), run as Meteor runs them: who may
// ask the agent to change a slate, continue a conversation, hand it files, remove its rows and read a slate's
// first prompt (2026-12-11 audit C4: the file was pinned as text). The model is never called: req and
// processConversation are stand-ins that record whether a request got that far. Each guard has a mutation in
// meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const reached = { req: [], processConversation: [], answer: null }
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/methods/ai/req', {
  default: async (opts) => {
    reached.req.push(opts)
    return reached.answer ? reached.answer(opts) : { abort: true, abortMessage: 'stand-in model: no answer' }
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
  reached.answer = null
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

// Rows of one conversation, in the order they were said: each [who, the slate's share id].
const said = (aid, ...rows) => db.aiContent.insertMany(rows.map(([userId, slateShareId], i) => ({
  _id: `${aid}-${i}`, aid, userId, ...(slateShareId && { slateShareId }), role: 'node', created: i + 1, prompt: { role: 'user', content: `line ${i}` },
})))
const goOn = (who, opts) => call('openai.chat', who, { content: ['go on'], errorChecks: [], ...opts })

test('openai.chat: a conversation goes on for its own person, and for whoever may edit the slates it was said on', async () => {
  await said('aid-mixed', ['stranger', 'share-p'], ['owner', 'share-p'])
  await said('aid-gone', ['owner', 'share-gone'], ['owner', 'share-gone'])
  await said('aid-nowhere', ['stranger', 'share-s'], ['owner', null])
  await db.slates.insertOne({ _id: 'slate-s', shareId: 'share-s', userId: 'stranger', options: { isPrivate: true } })
  for (const opts of [
    { aid: 'aid-mixed' }, { aid: 'aid-mixed', shareId: 'share-s' },
    { aid: 'aid-gone' }, { aid: 'aid-gone', shareId: 'share-gone' },
    { aid: 'aid-nowhere' }, { aid: 'aid-nowhere', shareId: 'share-s' },
  ]) {
    await refused(goOn('stranger', opts), 'conversation-denied', /belongs to another slate/)
    if (opts.shareId) await refused(call('openai.welcome', 'stranger', { shareId: opts.shareId, slateAid: opts.aid, content: 'go on' }), 'conversation-denied', /belongs to another slate/)
  }
  assert.equal(reached.req.length + reached.processConversation.length, 0)
  // whoever may edit the slate goes on with what was said on it, whoever began
  for (const who of ['owner', 'editor']) await goOn(who, { aid: 'aid-mixed', shareId: 'share-p' })
  assert.equal(reached.processConversation.length, 2)
})

test('openai.chat: a person goes on with their own conversation on a slate that is not saved yet, or is gone', async () => {
  await said('aid-new', ['stranger', 'share-new'], ['stranger', 'share-new'])
  // the page's own mark that the drawing has settled names nobody
  await db.aiContent.insertOne({ _id: 'aid-new_layout_settled', aid: 'aid-new', slateShareId: 'share-new', layoutSettled: true })
  await goOn('stranger', { aid: 'aid-new', shareId: 'share-new' })
  await goOn('stranger', { aid: 'aid-new' })
  assert.equal(reached.processConversation.length, 2)
})

test('openai.chat: a guest who signs in to an account goes on with what they said as the guest', async () => {
  await db.users.insertMany([{ _id: 'guest', isAnonymous: true, handedOverTo: 'stranger' }, { _id: 'guest-2', isAnonymous: true, handedOverTo: 'owner' }, { _id: 'member', handedOverTo: 'stranger' }])
  await said('aid-guest', ['guest', 'share-new'], ['stranger', 'share-new'])
  await goOn('stranger', { aid: 'aid-guest', shareId: 'share-new' })
  assert.equal(reached.processConversation.length, 1)
  // another person's guest, or an account that is no guest, is somebody else
  await said('aid-guest-2', ['guest', 'share-new'], ['guest-2', 'share-new'])
  await said('aid-member', ['member', 'share-new'])
  for (const aid of ['aid-guest-2', 'aid-member']) await refused(goOn('stranger', { aid, shareId: 'share-new' }), 'conversation-denied', /belongs to another slate/)
  assert.equal(reached.processConversation.length, 1)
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

// A slate's first words (openai.welcome with initialPrompt): the model names a kind of slate, the page draws it.
const kindAnswer = (intentionId, more = {}) => ({ message: { role: 'assistant', content: null }, toolCall: { id: 'call', name: 'setIntention', arguments: {
  intentionId, background: { baseColor: '#ffffff', gradientLength: 1, radialOrLinear: 'linear' }, instructions: 'word '.repeat(80).trim(), intentionItems: [{ key: 'topic', value: 'tea' }], ...more,
} } })
const firstWords = (who, shareId, currentSlate = { nodes: [] }) => call('openai.welcome', who, { shareId, initialPrompt: 'a timeline of tea', currentSlate })

test('openai.welcome: a slate that has notes is refused before anything is asked, counted or said in its chat', async () => {
  reached.answer = () => kindAnswer('timeline-visualizer')
  // what the page says it has; what only the server knows (a page still loading, or from before this rule)
  await assert.rejects(firstWords('owner', 'share-p', SLATE), failsWith('slate_has_notes'))
  await db.slates.updateOne({ _id: 'slate-p' }, { $set: { nodes: [{ options: { id: 'n1', text: 'Kickoff' } }] } })
  for (const sent of [{ nodes: [] }, undefined, null]) {
    await assert.rejects(call('openai.welcome', 'editor', { shareId: 'share-p', initialPrompt: 'a timeline of tea', currentSlate: sent }), (error) => error.error === 'slate_has_notes' && /already has notes/.test(error.reason))
  }
  assert.equal(reached.req.length, 0)
  assert.deepEqual(await chatMessages('share-p'), [])
  assert.equal(await db.aiContent.countDocuments({ slateShareId: 'share-p' }), 2, 'the two rows that were there')
  // who may not change the slate hears that, and nothing about its notes
  for (const who of ['viewer', 'stranger']) await assert.rejects(firstWords(who, 'share-p'), failsWith('slate-denied'), who)
})

test('openai.welcome: on a slate without notes every kind is answered as before', async () => {
  const { generationKinds } = await import('../web/app/server/methods/ai/generation-kinds.mjs')
  const kinds = generationKinds()
  assert.equal(kinds.length, 8)
  // (the kind that fills a template becomes the default one where no template is named)
  const fallback = kinds.find((kind) => kind.isDefault)
  for (const kind of kinds) {
    reached.req.length = 0
    reached.answer = () => kindAnswer(kind._id)
    const answer = await firstWords('owner', 'share-p')
    assert.equal(reached.req.length, 1, kind._id)
    assert.deepEqual(answer.intention, kind.basedOnTemplate ? fallback : kind, kind._id)
    assert.ok('slateTemplateId' in answer)
    assert.deepEqual(answer.intentionItems, [{ key: 'topic', value: 'tea' }])
  }
})

test('openai.welcome: notes that came while the model answered stay, and no template goes over them', async () => {
  await db.slates.insertOne({ _id: 'template', shareId: 'share-t', userId: 'owner', nodes: [], options: { name: 'Retro', description: 'x', isTemplate: true, templateApproved: true, isPublic: true } })
  reached.answer = async () => {
    await db.slates.updateOne({ _id: 'slate-p' }, { $set: { nodes: [{ options: { id: 'n1', text: 'Kickoff' } }] } })
    return kindAnswer('timeline-visualizer', { slateTemplateId: 'share-t' })
  }
  const answer = await firstWords('owner', 'share-p')
  assert.equal(answer.intention._id, 'timeline-visualizer')
  for (const persona of Object.values(answer.intention.ai.decisionTree)) assert.equal(persona.removeExistingNodes, false)
  assert.ok(!('slateTemplateId' in answer))
})
