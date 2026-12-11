// The conversation pipeline (web/app/server/methods/ai/processConversation.js), run as openai.chat runs it,
// with a stand-in model: what it writes stays with the slate and the person who asked (2026-12-11 audit C4:
// the file was pinned as text). Every row it makes carries the conversation, the slate and the person
// (the aiContent publication, openai.deleteAIContent and conversation-denied read them); a model's
// "delete these notes" reaches only this slate's notes; a meter refusal offers its pay action to the person
// refused, nobody else. Each guard has a mutation in meteor-mutations.test.mjs that must turn a test below red.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const answers = []
const asked = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/methods/ai/req', { default: async (opts) => { asked.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no more answers' } } })
meteor.mock('server/methods/images', { searchGoogleImages: async () => ({ items: [] }) })
meteor.mock('server/methods/ai/getNounPaths', { default: async () => 'M0,0' })
const { default: processConversation } = await import('../web/app/server/methods/ai/processConversation.js')
const { db } = meteor

const OPTS = {
  id: 'aid-1', aid: 'aid-1', userId: 'ana', orgId: 'team1', shareId: 'share-a', provider: 'openai',
  prompts: [{ role: 'system', content: 'you draw slates' }, { role: 'user', content: 'plan our offsite' }],
  errorChecks: [], isNew: false,
}
const run = (opts = {}) => meteor.call('test.run', { userId: 'ana' }, { ...OPTS, ...opts })
meteor.Meteor.methods({ 'test.run': (opts) => processConversation(opts) })

beforeEach(async () => {
  meteor.resetDb()
  answers.length = 0
  asked.length = 0
  await db.users.insertMany([{ _id: 'ana', orgId: 'team1' }, { _id: 'bo', orgId: 'team2' }])
})

test('a new conversation\'s first row names the person who asked and the slate', async () => {
  answers.push({ abort: true, abortMessage: 'stand-in stop' })
  await run({ isNew: true })
  const coordinator = await db.aiContent.findOne({ role: 'coordinator' })
  assert.equal(coordinator.aid, 'aid-1')
  assert.equal(coordinator.userId, 'ana')
  assert.equal(coordinator.orgId, 'team1')
  assert.equal(coordinator.slateShareId, 'share-a')
})

test('the notes a model draws are rows of this conversation, this slate and this person', async () => {
  answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Book the venue' }], suggestion: 'Here is a start.' } } })
  await run()
  const rows = await db.aiContent.find({ role: 'node' }).toArray()
  assert.ok(rows.length >= 1)
  for (const row of rows) {
    assert.equal(row.aid, 'aid-1')
    assert.equal(row.userId, 'ana')
    assert.equal(row.slateShareId, 'share-a')
  }
  assert.deepEqual((await db.messages.find({}).toArray()).map((m) => [m.slateShareId, m.text]), [['share-a', 'Here is a start.']])
})

test('a model\'s "delete these notes" reaches only this slate\'s notes', async () => {
  await db.aiContent.insertMany([
    { _id: 'mine', aid: 'aid-1', slateShareId: 'share-a', userId: 'ana', role: 'node', parentId: 'note_n9', description: 'old idea' },
    { _id: 'theirs', aid: 'aid-other', slateShareId: 'share-b', userId: 'bo', role: 'node', parentId: 'note_n9', description: 'Bo\'s idea' },
  ])
  answers.push({ provider: 'openai', toolCall: { arguments: { deleteNoteIds: ['n9'] } } })
  await run()
  assert.equal((await db.aiContent.findOne({ _id: 'mine' })).deleted, true)
  assert.equal((await db.aiContent.findOne({ _id: 'theirs' })).deleted, undefined)
  assert.equal((await db.messages.find({ slateShareId: 'share-b' }).toArray()).length, 0)
})

test('a meter refusal is posted to the slate, offering its action only to the person refused', async () => {
  answers.push({ abort: true, abortMessage: 'You have used today\'s free agent requests.', refusal: { code: 'agent-allowance', pay: true } })
  assert.equal(await run(), false)
  const [row] = await db.messages.find({}).toArray()
  assert.equal(row.slateShareId, 'share-a')
  assert.deepEqual(row.refusal, { code: 'agent-allowance', userId: 'ana' })
  const abort = await db.aiContent.findOne({ abort: true })
  assert.deepEqual([abort.aid, abort.userId, abort.slateShareId, abort.refusal?.userId], ['aid-1', 'ana', 'share-a', 'ana'])
  assert.equal(asked.length, 1)
})
