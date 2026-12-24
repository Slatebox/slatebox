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
let picturesHere = true
const searched = []
meteor.mock('server/methods/images', { picturesOpen: async () => picturesHere, searchGoogleImages: async ({ query }) => { searched.push(query); return { items: [] } } })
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
  searched.length = 0
  picturesHere = true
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

// 2026-12-24, TEST: words on an empty slate ended with nothing drawn, and the page that asked was never told: its feed
// holds only the agent's own rows (aiDerived), and the row that said so was not one.
test('a drawing that could not be made is told to the page that asked', async () => {
  answers.push({ abort: true, abortMessage: 'The agent ran out of room before it finished.' })
  assert.equal(await run({ firstDrawing: true }), false)
  const rows = await db.aiContent.find({ aid: 'aid-1', aiDerived: true }).toArray()
  assert.deepEqual(rows.map((row) => [row.abort, row.text, row.userId, row.slateShareId]), [[true, 'The agent ran out of room before it finished.', 'ana', 'share-a']])
})

test('a first drawing that holds nothing is told to the page, without another try; a later turn may have nothing to add', async () => {
  const empty = { provider: 'openai', toolCall: { arguments: { notes: [], suggestion: ' ', waiting: false } } }
  const said = async () => (await db.aiContent.find({ abort: true }).toArray()).map((row) => [row.answered, row.aiDerived, row.text])
  answers.push(empty)
  await run({ firstDrawing: true })
  assert.deepEqual([asked.length, asked[0].validateResponse], [1, undefined])
  assert.deepEqual(await said(), [[undefined, true, 'The agent’s answer could not be used. Try again, or say it another way.']])
  answers.push(empty)
  await run({ firstDrawing: false, id: 'aid-2', aid: 'aid-2' })
  assert.equal((await said()).length, 1)
})

test('an answer that keeps breaking its kind\'s rules ends in words, not in asking for ever', async () => {
  const errorChecks = [{ type: 'noteWordCount', limit: 1 }]
  answers.push(...Array(12).fill({ provider: 'openai', json: {}, toolCall: { arguments: { notes: [{ id: 'n1', description: 'far too many words' }] } } }))
  assert.equal(await run({ firstDrawing: true, errorChecks }), false)
  assert.equal(asked.length, 3)
  assert.equal((await db.aiContent.find({ abort: true, aiDerived: true }).toArray()).length, 1)
})

test('the agent is offered searched pictures only where this person can have them', async () => {
  const functions = [{ name: 'respond', parameters: { properties: { notes: { type: 'array', items: { properties: { description: { type: 'string' }, imageSearch: { type: 'string' } }, required: ['description', 'imageSearch'] } } } } }]
  const drawn = { provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Book the venue', imageSearch: 'a town hall' }] } } }
  answers.push(structuredClone(drawn), structuredClone(drawn))
  await run({ functions })
  assert.deepEqual(asked[0].functions, functions)
  assert.deepEqual(searched, ['a town hall'])
  picturesHere = false
  await run({ functions, id: 'aid-2', aid: 'aid-2' })
  const { items } = asked[1].functions[0].parameters.properties.notes
  assert.deepEqual([Object.keys(items.properties), items.required], [['description'], ['description']])
  assert.match(asked[1].prompts[0].content, /never use imageSearch/)
  assert.equal(asked[1].prompts.at(-1).role, 'user')
  assert.deepEqual(searched, ['a town hall'], 'one that is still asked for is not searched')
})

test('a new slate answered in words alone is told to the page that waits for a drawing; an answer with notes is not', async () => {
  answers.push({ provider: 'openai', toolCall: { arguments: { notes: [], suggestion: 'Which month is it?' } } })
  await run({ firstDrawing: true })
  const said = async () => (await db.aiContent.find({ abort: true }).toArray()).map((row) => [row.answered, row.aiDerived, row.text])
  assert.deepEqual(await said(), [[true, true, 'Which month is it?']])
  answers.push({ provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Book the venue' }], suggestion: 'Here is a start.' } } })
  await run({ firstDrawing: true, id: 'aid-2', aid: 'aid-2' })
  assert.equal((await said()).length, 1)
})
