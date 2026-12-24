// What the server says of a Keep in Ask Slatebox to the other open pages: the runs its notes were saved in, with the
// conversation revision it made (server/methods/canvas-conversation.js, slates.presentationState). Loaded with the Meteor
// stand-ins, from web/app as the exec runner needs (meteor-owner-guards.test.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/kept-elsewhere-server.test.mjs
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => false, requireCloudLicense() {} })
await import('../web/app/server/main.js').catch(() => {})
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/creative-slates.js')

test('a Keep of notes alone names the runs that drew them, for one revision only', async () => {
  const { db } = meteor
  await db.users.insertMany(['ana', 'ben'].map((id) => ({ _id: id, isAnonymous: false, profile: { firstName: id }, emails: [{ address: `${id}@example.com`, verified: true }] })))
  await db.slates.insertMany([{ _id: 'draw1', shareId: 'drawShare1', userId: 'ana', orgId: null, revision: 4, nodes: [], options: { name: 'Drawing', isPrivate: true } }])
  const connection = { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {} }
  const ana = (name, ...args) => meteor.call(name, { userId: 'ana', connection }, ...args)
  const state = async () => { const seen = await meteor.subscribe('slates.presentationState', { userId: 'ana' }, 'drawShare1'); await seen.stop?.(); return seen.docs.at(-1) }
  assert.deepEqual([(await state()).nativeConversationRevision, (await state()).kept], [0, null])
  const shown = await ana('canvasConversation.preview', 'drawShare1', 'draw Ask -> Build -> Ship', [], null, null)
  const kept = await ana('canvasConversation.keep', 'drawShare1', shown.id)
  assert.equal(kept.revisions.length, 1)
  assert.deepEqual((await state()).kept, { at: kept.nativeConversationRevision, revisions: kept.revisions })
  assert.equal((await db.slateOperationRuns.findOne({ slateShareId: 'drawShare1' })).revision, kept.revisions[0], 'the run every open page is sent')
  // pressed twice: the same answer, and nothing moves
  assert.deepEqual(await ana('canvasConversation.keep', 'drawShare1', shown.id), kept)
  // anything else that moves the conversation (a board added) names no runs
  await db.slates.updateOne({ _id: 'draw1' }, { $inc: { nativeConversationRevision: 1 } })
  assert.equal((await state()).kept, null)
})
