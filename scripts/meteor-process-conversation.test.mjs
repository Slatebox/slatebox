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
let picturesHere = true, found = null
const searched = []
let own
meteor.mock('server/methods/images', {
  ownPicturesOpen: async () => (typeof own.open === 'function' ? own.open() : own.open), freePicturesOn: () => own.on, googleOrOwnPictureForNote: async ({ query, free }) => { own.first.push(query); return own.googleHas(query) ?? (free() ? own.give(query) : null) }, accountBringsPictures: async () => own.guest,
  ownPictureForNote: async ({ query, used }) => { own.asked.push(query); assert.ok(used instanceof Set); return own.give(query) },
  articlePicturesFor: async (queries) => { own.together.push(queries); return new Map() }, googlePicturesFirst: async () => own.google,
  picturesOpen: async () => picturesHere, pictureForNote: async ({ query }) => { searched.push(query); if (found instanceof Error) throw found; return found },
  searchYourselfWords: async () => own.classSlate ?? null,
})
meteor.mock('server/methods/ai/getNounPaths', { default: async () => 'M0,0' })
const { NO_PICTURES_WORDS, asksForPictures } = await import('../web/app/server/methods/ai/skipped-pictures.mjs')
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
  picturesHere = true; found = null
  own = { on: true, first: [], googleHas: () => null, open: false, guest: false, google: false, asked: [], together: [], give: () => null }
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

test('a first drawing that holds nothing is told to the page, asked for once more by itself; a later turn is not asked again, and is told as well', async () => {
  const empty = { provider: 'openai', toolCall: { arguments: { notes: [], suggestion: ' ', waiting: false } } }
  const said = async () => (await db.aiContent.find({ abort: true }).toArray()).map((row) => [row.answered, row.aiDerived, row.text])
  answers.push(empty, empty)
  await run({ firstDrawing: true })
  assert.deepEqual([asked.length, asked[0].validateResponse], [2, undefined])
  assert.deepEqual(await said(), [[undefined, true, 'The agent’s answer could not be used. Try again, or say it another way.']])
  answers.push(empty)
  await run({ firstDrawing: false, id: 'aid-2', aid: 'aid-2' })
  // (it costs nothing either: scripts/first-drawing-road.test.mjs, with the meter)
  assert.equal(asked.length, 3)
  assert.deepEqual((await said()).map(([, , text]) => text), Array(2).fill('The agent’s answer could not be used. Try again, or say it another way.'))
})

test('an answer that keeps breaking its kind\'s rules ends in words, not in asking for ever', async () => {
  const errorChecks = [{ type: 'noteWordCount', limit: 1 }]
  answers.push(...Array(12).fill({ provider: 'openai', json: {}, toolCall: { arguments: { notes: [{ id: 'n1', description: 'far too many words' }] } } }))
  assert.equal(await run({ firstDrawing: false, errorChecks }), false)
  assert.equal(asked.length, 3)
  assert.equal((await db.aiContent.find({ abort: true, aiDerived: true }).toArray()).length, 1)
  // a slate's first drawing: once more, no oftener
  await run({ firstDrawing: true, errorChecks, id: 'aid-3', aid: 'aid-3' })
  assert.equal(asked.length, 5)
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

test('pictures were asked for and none came: said once, in one sentence; not where one came, nobody asked, or nothing was drawn', async () => {
  const drawn = { provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Beagle', imageSearch: 'a beagle' }, { id: 'n2', parentId: 'main', description: 'Poodle' }] } } }
  const functions = [{ name: 'respond', parameters: { properties: { notes: { type: 'array', items: { properties: { description: { type: 'string' }, imageSearch: { type: 'string' } } } } } } }]
  const said = async () => (await db.messages.find({ text: NO_PICTURES_WORDS }).toArray()).length
  const ask = async (content, given = {}, answer = drawn) => { const before = await said(); answers.push(structuredClone(answer)); const id = `pic-${asked.length}`; await run({ functions, id, aid: id, prompts: [{ role: 'user', content }], ...given }); return await said() - before }
  picturesHere = false
  assert.equal(await ask('dog breeds with pictures'), 1)
  assert.equal(await ask([{ type: 'text', text: 'dog breeds with pictures' }]), 1)
  assert.equal(await ask('dog breeds'), 0)
  assert.equal(await ask('dog breeds without pictures'), 0)
  assert.equal(await ask('dog breeds with pictures', { firstDrawing: true }, { provider: 'openai', toolCall: { arguments: { notes: [], suggestion: 'Which breeds?' } } }), 0)
  picturesHere = true
  assert.equal(await ask('dog breeds with pictures'), 1, 'searched, and nothing found')
  assert.equal(await ask('dog breeds with pictures', { functions: [] }, { provider: 'openai', toolCall: { arguments: { notes: [{ id: 'n1', parentId: 'main', description: 'Beagle' }] } } }), 1, 'a kind that has no pictures')
  found = { url: 'https://img.example/beagle.jpg', width: 300, height: 200, credit: null }
  assert.equal(await ask('dog breeds with pictures'), 0)
})

const TOOL = (required = ['description']) => [{ name: 'respond', parameters: { properties: { notes: { type: 'array', items: { properties: { description: { type: 'string' } }, required } } } } }]
const answerWith = (notes) => ({ provider: 'openai', toolCall: { arguments: { notes: notes.map((note, i) => ({ id: `n${i}`, parentId: 'main', ...note })) } } })
const notesOf = async (aid) => (await db.aiContent.find({ aid, role: 'node' }).toArray()).filter((row) => row.description || row.image)

test('a person\'s own drawing gets a few free pictures: in any kind, asked for at once, each with its credit, and never more than six', async () => {
  own.open = true; picturesHere = false
  own.give = (query) => ({ url: `/files/${query}.jpg`, width: 400, height: 300, credit: { title: query, source: 'The Met', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', page: 'https://met.example/1' } })
  answers.push(answerWith(Array.from({ length: 9 }, (_, i) => ({ description: `Breed ${i}`, imageSearch: `dog ${i}` }))))
  await run({ functions: TOOL(), prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
  const { items } = asked[0].functions[0].parameters.properties.notes
  assert.deepEqual([Object.keys(items.properties), items.required], [['description', 'imageSearch'], ['description']], 'offered, never required')
  assert.match(asked[0].prompts[0].content, /^Up to 6 notes/); assert.equal(asked[0].prompts.at(-1).content, 'dog breeds with pictures')
  assert.deepEqual([own.asked.length, searched.length], [6, 0], 'no paid search')
  const notes = await notesOf('aid-1')
  assert.deepEqual([notes.length, notes.filter((note) => note.image).length], [9, 6])
  for (const note of notes.filter((one) => one.image)) { assert.match(JSON.stringify(note.cite), /The Met.*CC0|CC0.*The Met/); assert.deepEqual([note.width, note.height], [240, 180], 'a size of its own shape') }
  assert.equal(await db.messages.countDocuments({ text: /couldn't add pictures/ }), 0)
})

test('a picture that is not found, or whose source is down, leaves its note whole; when none is found it is said once', async () => {
  own.open = true
  own.give = (query) => { if (query === 'down') throw new Error('did not answer'); return null }
  answers.push(answerWith([{ description: 'Beagle', imageSearch: 'beagle' }, { description: 'Poodle', imageSearch: 'down' }, { imageSearch: 'terrier' }]))
  await run({ functions: TOOL(), prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
  const notes = await notesOf('aid-1')
  assert.deepEqual(notes.map((note) => [note.description, 'image' in note, 'cite' in note]).sort(), [['Beagle', false, false], ['Poodle', false, false], ['terrier', false, false]])
  assert.equal(await db.messages.countDocuments({ text: NO_PICTURES_WORDS }), 1)
})

test('open when the drawing was asked for and shut once it is there (a student edited the slate meanwhile): nothing is searched, and the notes are whole', async () => {
  const kind = TOOL(['description', 'imageSearch']); kind[0].parameters.properties.notes.items.properties.imageSearch = { type: 'string' }
  for (const google of [false, true]) {
    let times = 0
    own.open = () => (times += 1) === 1; own.google = google; own.give = () => ({ url: '/files/k.jpg', width: 9, height: 6, credit: null }); own.googleHas = own.give; own.classSlate = 'Class slates have none.'
    const aid = `aid-${google}`
    answers.push(answerWith([{ description: 'Beagle', imageSearch: 'beagle' }, { imageSearch: 'terrier' }]))
    await run({ id: aid, aid, functions: kind, prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
    assert.deepEqual([times, own.asked.length, own.first.length, own.together.length, searched.length], [2, 0, 0, 0, 0], `Google first: ${google}`)
    const notes = await db.aiContent.find({ aid, role: 'node' }).toArray()
    assert.ok(notes.some((note) => note.description === 'Beagle') && notes.every((note) => !note.image))
  }
  assert.equal(await db.messages.countDocuments({ text: 'Class slates have none.' }), 2, 'and it is said')
})

test('nobody asked and the kind has no pictures: nothing is offered. A kind whose look has them gets the free ones', async () => {
  own.open = true
  answers.push(answerWith([{ description: 'Beagle', imageSearch: 'beagle' }]))
  await run({ functions: TOOL(), prompts: [{ role: 'user', content: 'dog breeds' }] })
  assert.deepEqual([asked[0].functions, asked[0].prompts.length, own.asked.length], [TOOL(), 1, 0])
  const kind = TOOL(['description', 'imageSearch']); kind[0].parameters.properties.notes.items.properties.imageSearch = { type: 'string' }
  answers.push(answerWith([{ description: 'Beagle', imageSearch: 'beagle' }]))
  await run({ id: 'aid-2', aid: 'aid-2', functions: kind, prompts: [{ role: 'user', content: 'dog breeds' }] })
  assert.deepEqual([own.asked, asked[1].functions[0].parameters.properties.notes.items.required], [['beagle'], ['description']])
  assert.equal(await db.messages.countDocuments({ text: NO_PICTURES_WORDS }), 0, 'nobody asked for one')
})

test('while Google answers for who has it, its pictures come first; where it finds none or refuses, the free ones do, six at most', async () => {
  const PICTURE = { url: '/files/k.jpg', width: 960, height: 720, credit: null }
  const eight = answerWith(Array.from({ length: 8 }, (_, i) => ({ description: `Dog ${i}`, imageSearch: `dog ${i}` })))
  const kind = TOOL(); kind[0].parameters.properties.notes.items.properties.imageSearch = { type: 'string' }
  const drawn = async () => { answers.push(structuredClone(eight)); await run({ functions: kind, prompts: [{ role: 'user', content: 'dog breeds with pictures' }] }); const rows = await db.aiContent.find({ role: 'node' }).toArray(); await db.aiContent.deleteMany({}); return rows.filter((row) => row.image).length }
  own.open = true; own.google = true; own.give = () => PICTURE
  own.googleHas = () => PICTURE
  assert.equal(await drawn(), 8); assert.deepEqual([own.first.length, searched.length, own.together.length], [8, 0, 0], 'Google has them all, as today')
  assert.match(asked.at(-1).functions[0].parameters.properties.notes.items.properties.imageSearch.description, /One to three plain English words .* never a name/)
  own.googleHas = () => null
  assert.equal(await drawn(), 6, 'nothing found: a few free ones')
  // Google's to nobody else: without it every word is asked for together
  own.first.length = 0; own.asked.length = 0; own.google = false
  await drawn(); assert.deepEqual([own.first.length, own.asked.length, own.together.map((some) => some.length)], [0, 6, [6]])
})

test('with nothing turned on a drawing is asked for, made and answered as it was: Google\'s pictures as many as it names, and no new sentence', async () => {
  own.on = false; found = { url: 'https://example.org/a.jpg', width: 9, height: 6, credit: null }
  const kind = TOOL(['description', 'imageSearch']); kind[0].parameters.properties.notes.items.properties.imageSearch = { type: 'string' }
  answers.push(answerWith(Array.from({ length: 8 }, (_, i) => ({ description: `Dog ${i}`, imageSearch: `a dog that is number ${i}` }))), answerWith([{ description: 'Beagle' }]))
  await run({ functions: kind, prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
  assert.deepEqual([asked[0].functions, asked[0].prompts.length, searched.length, own.asked.length, own.first.length], [kind, 1, 8, 0, 0])
  picturesHere = false; await run({ id: 'aid-2', aid: 'aid-2', functions: TOOL(), prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
  assert.equal(await db.messages.countDocuments({ text: /pictures/ }), 0)
})

test('a guest who asks for pictures is told that an account, which is free, is what is missing', async () => {
  own.guest = true; picturesHere = false
  answers.push(answerWith([{ description: 'Beagle' }]))
  await run({ functions: TOOL(), prompts: [{ role: 'user', content: 'dog breeds with pictures' }] })
  assert.deepEqual((await db.messages.find({ text: /pictures/ }).toArray()).map((row) => row.text), ["I couldn't add pictures to this drawing: that takes an account, which is free."])
})

test('what asks for pictures, and what does not: no kind of drawing asks for them by its own words', async () => {
  for (const words of ['dog breeds with pictures', 'Dog breeds, with some nice photos', 'dogs and pictures', 'add pictures', 'a timeline of flight, a picture for each step', 'photos of our products', 'planets, each with its own image', 'show images for every city']) assert.equal(asksForPictures(words), true, words)
  for (const words of ['draw a picture of our roadmap', 'dog breeds', 'dog breeds without pictures', 'no pictures please, but add words', 'don’t use any images', 'a big picture view of strategy', 'a mind map of image processing', 'sell pictures online', '', null]) assert.equal(asksForPictures(words), false, words)
  const { default: kinds } = await import('../web/app/server/methods/ai/generation-kinds-data.mjs')
  const strings = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [])
  assert.deepEqual(strings(kinds).filter(asksForPictures), [])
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

test('a drawing nobody answered is said as that: no provider, no status, and nothing to say another way', async () => {
  answers.push({ abort: true, failure: 'infra', abortMessage: 'Sorry, I ran into a problem. x returned an error (HTTP 503).' })
  await run({ firstDrawing: true })
  const rows = await db.aiContent.find({ aid: 'aid-1', abort: true }).toArray()
  assert.deepEqual(rows.map((row) => row.text), ["Slatebox couldn't answer just now. Your words are still here, so you can send them again in a moment."])
})
