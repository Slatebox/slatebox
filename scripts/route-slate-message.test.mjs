// openai.routeSlateMessage works on the slate it names, with that slate's chat.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/route-slate-message.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const asked = []
meteor.mock('sharp', { default: () => { throw new Error('not drawn here') } })
meteor.mock('server/methods/ai/req', { default: async (one) => { asked.push(one); return { abort: true, abortMessage: 'none' } } })
meteor.mock('server/methods/ai/processConversation', { default: async () => true })
await import('../web/app/server/methods/openai.js')
const CONSTANTS = (await import('../web/app/imports/api/common/constants.js')).default
const { db } = meteor

// queries as Meteor's Mongo package sends them
const known = (query) => (query && Object.getPrototypeOf(query) === Object.prototype ? Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined)) : query)
for (const collection of [db.slates, db.messages]) { const find = collection.find.bind(collection); collection.find = (query, options) => find(known(query), options) }

test('a message is routed with the chat of the slate it names, and with no other', async () => {
  const slate = (id, userId) => ({ _id: id, shareId: `share-${id}`, userId, options: { isPrivate: true } })
  const line = (id, text) => ({ _id: `m-${id}`, slateShareId: `share-${id}`, type: CONSTANTS.messageTypes.chat, userId: 'x', text, timestamp: 1 })
  const send = async (input) => {
    meteor.resetDb(); asked.length = 0
    await db.users.insertMany([{ _id: 'ana' }, { _id: 'ben' }])
    await db.slates.insertMany([slate('one', 'ana'), slate('two', 'ben')])
    await db.messages.insertMany([line('one', 'words of slate one'), line('two', 'words of slate two')])
    return meteor.call('openai.routeSlateMessage', { userId: 'ana' }, { userMessage: 'hello', currentSlate: { nodes: [{ id: 'n' }] }, ...input }).then(() => 'through', () => 'refused')
  }
  for (const shareId of [undefined, null, '', 1, ['share-one'], { $ne: 'share-two' }, 'share-two', 'share-none']) {
    assert.equal(await send({ shareId }), 'refused', JSON.stringify(shareId))
    assert.equal(asked.length, 0, JSON.stringify(shareId))
  }
  assert.equal(await send({}), 'refused')
  assert.equal(asked.length, 0)
  await send({ shareId: 'share-one' })
  assert.equal(asked.length, 1)
  assert.match(JSON.stringify(asked), /words of slate one/)
  assert.doesNotMatch(JSON.stringify(asked), /words of slate two/)
})
