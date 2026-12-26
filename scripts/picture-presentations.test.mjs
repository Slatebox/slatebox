// A presentation has pictures from the open collections only where somebody asks for them, or the operator turned them on for
// every presentation (pictureSearch.presentations). Each way one is planned: Present, Present again, Ask Slatebox's own, an
// agent's create_presentation. Without either, it does what a server with no collections does: the same searches at Google,
// the same pictures, the same generated ones.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const asked = { google: [], made: [], museums: [], articles: [] }, answers = []
let googleKey = true
const FOUND = { link: 'https://example.org/a.jpg', title: 'A', displayLink: 'example.org', image: { width: 200, height: 100, thumbnailLink: 'https://example.org/t.jpg', contextLink: 'https://example.org' } }
const reply = (body) => ({ ok: true, status: 200, headers: new Map(), json: async () => body, text: async () => JSON.stringify(body) })
meteor.mock('node-fetch', { default: async (url) => {
  if (String(url).includes('stability')) { asked.made.push(String(url)); return reply({ artifacts: [{ base64: 'iVBORw0KGgo=' }] }) }
  asked.google.push(String(url)); return reply({ items: [FOUND], queries: {} })
} })
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
const MUSEUM = (word) => ({ id: `aic:${word}`, title: word, source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', image: `https://www.artic.edu/${word}.jpg`, width: 900, height: 600, license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } })
meteor.mock('server/pictures/meteor', {
  openPictures: { search: async ({ query }) => { asked.museums.push(query); return { records: [MUSEUM(query)], more: false } }, articles: async (queries) => { asked.articles.push(...queries); return new Map(queries.map((query) => [query, null])) } },
  keepPicture: async ({ id }) => ({ url: `https://files.example/${id}.jpg`, stored: `https://files.example/${id}.jpg`, width: 900, height: 600, credit: { id } }), dropPicture: async () => {}, copiesLeft: async () => 60,
})
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async () => answers.shift() ?? { abort: true, abortMessage: 'no more answers' } })
meteor.mock('server/methods/ai/ai-settings', {
  auxCredential: async (kind) => (kind === 'google-cse' ? googleKey ? { apiKey: 'test', model: 'test' } : null : kind === 'stability' ? { apiKey: 'test' } : null),
  resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch,
})
const { Meteor, db } = meteor
const PLAIN = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
Meteor.settings = PLAIN
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deckPicturesAsked } = await import('../web/app/server/methods/deck-pictures-asked.mjs')
const { withPictures } = await import('../web/app/imports/api/common/with-pictures.mjs')
const { matchSharePresent } = await import('../web/app/imports/api/common/chat-intents/share-present.mjs')
const quiet = async (fn) => { const { log, error, warn, info } = console; console.log = console.error = console.warn = console.info = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn, info }) } }

const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80 }, relationships: { associations: [] } })
const NOTES = [note('a', 'Lighthouse', 0, 0), note('b', 'Harbor', 300, 0), note('c', 'Volcano', 0, 300), note('d', 'Next steps', 300, 300)]
// what the planner answers: a picture on the cover and on a step, as it does unasked
const plan = () => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Coast', description: 'The coast', opening: 'All of it', closing: 'That is all', style: 'editorial', title: 'Our coast', cover: { query: 'lighthouse', why: 'the topic' },
  segments: [{ nodeIds: ['a', 'b'], narrative: 'Why', duration: 3000, layout: 'split', image: { query: 'harbor', why: 'where it is' } }, { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group' }],
} }] } })
const clear = () => { for (const list of Object.values(asked)) list.length = 0; answers.length = 0 }
async function fresh(pictureSearch) {
  clear(); meteor.resetDb()
  Meteor.settings = { ...PLAIN, ...(pictureSearch && { pictureSearch }) }
  await db.users.insertOne({ _id: 'ana', profile: { name: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'coast', userId: 'ana', options: { id: 's1', name: 'Coast' }, nodes: NOTES })
}
const kept = () => db.slatePresentations.findOne({ slateShareId: 'coast' }, { sort: { version: -1 } })
const layout = (moved = 0) => ({ nodes: NOTES.map(({ options: o }) => ({ nodeId: o.id, description: o.text, metrics: { rotation: 0, bbox: { x: o.xPos + moved, y: o.yPos, width: 160, height: 80 } }, childrenNodes: [] })) })
const present = (more = {}) => { answers.push(plan()); return meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'coast', name: 'Coast' }, presentationData: JSON.stringify(layout()), ...more }) }
const create = (more = {}) => { answers.push(plan()); return createPresentationFor({ userId: 'ana', shareId: 'coast', ...more }) }

// each door, without a word about pictures, then with the wish in plain words
const DOORS = {
  Present: { plain: () => present() },
  'Present again, after a change': { before: () => present(), plain: () => present({ slateChanged: true, refinementMessage: 'My slate has changed, so please plan fresh viewpoints from its notes as they are now.' }) },
  'a refinement': { before: () => present(), plain: () => present({ refinementMessage: 'Make it bolder' }), wish: () => present({ refinementMessage: 'Make it bolder and add a picture of a lighthouse' }) },
  'Ask Slatebox': { plain: () => create({ inApp: true, brief: 'the coast' }), wish: () => create({ inApp: true, brief: 'the coast, with pictures' }) },
  "an agent's create_presentation": { agent: true, plain: () => create({ brief: 'the coast' }), wish: () => create({ brief: 'the coast, with pictures' }) },
  "an agent's, from a topic": { agent: true, plain: () => create({ topic: 'The coast' }), wish: () => create({ topic: 'The coast, with photos' }) },
}
const OPENVERSE = { openverse: { clientId: 'a', clientSecret: 'b' } }
async function run(door, step, settings) {
  await fresh(settings)
  if (door.before) { await quiet(door.before); clear(); await db.slatePresentations.updateMany({}, { $set: { imagesFound: 0, direction: null } }) }
  await quiet(door[step])
  const row = await kept()
  assert.ok(row?.direction?.steps?.length, 'a styled presentation was planned')
  const pictures = JSON.parse(JSON.stringify([row.direction.cover ?? null, ...row.direction.steps.map((one) => one.image ?? null)]), (key, value) => (key === 'url' ? String(value).replace(/_[A-Za-z0-9]{17}\./, '_x.') : value))
  return { museums: [...asked.museums, ...asked.articles], google: [...asked.google], made: asked.made.length, pictures }
}

for (const [name, door] of Object.entries(DOORS)) {
  for (const keys of [true, false]) test(`${name}, nobody asked for pictures, ${keys ? 'with' : 'without'} Google's keys: as on a server without the collections, and theirs only on the operator's word`, async () => {
    googleKey = keys
    const today = await run(door, 'plain', null)
    assert.deepEqual(today.museums, [])
    assert.ok(keys ? today.google.length > 0 : today.made > 0, 'this presentation wants pictures')
    for (const more of [{}, OPENVERSE, { wikipedia: true }, { studentsAndAgents: true }, { presentations: false }, { presentations: 'true' }]) {
      assert.deepEqual(await run(door, 'plain', { museums: true, ...more }), today, JSON.stringify(more))
    }
    assert.deepEqual(await run(door, 'plain', { wikipedia: true }), today, 'Wikipedia alone')
    const on = await run(door, 'plain', { museums: true, presentations: true, studentsAndAgents: true, ...OPENVERSE })
    assert.ok(on.museums.length > 0 && on.google.length === 0, 'on for every presentation')
  })
  if (door.wish) test(`${name}, asked for in plain words: from the museums with that setting off`, async () => {
    googleKey = true
    const got = await run(door, 'wish', { museums: true, ...OPENVERSE, ...(door.agent && { studentsAndAgents: true }) })
    assert.ok(got.museums.length > 0, 'the museums were asked')
    assert.ok(got.pictures.some((one) => /^https:\/\/files\.example\/aic:/.test(one?.url)), 'and a picture of theirs is in it')
    if (door.agent) assert.deepEqual((await run(door, 'wish', { museums: true, ...OPENVERSE })).museums, [], 'an agent only where they are on for agents')
  })
}

test('"another picture" is a person\'s own press: from the museums, whatever the setting says', async () => {
  googleKey = true
  await fresh({ museums: true, ...OPENVERSE }); await quiet(() => present())
  const row = await kept(); clear()
  await quiet(() => meteor.call('presentations.update', { userId: 'ana' }, { presentationId: row._id, marks: true, picture: { slot: 0, action: 'next' } })).catch(() => {})
  assert.ok(asked.museums.length > 0)
})

test('what counts as asking', () => {
  for (const words of ['add a picture of a lighthouse to step 2', 'Add a picture to more steps, each with a clear reason tied to its notes.', 'show me a picture of the harbor on step 3', 'can you put some images in', 'I want pictures', 'illustrate it with photos', 'replace the second picture with a boat', 'another picture on step 2'])
    assert.equal(deckPicturesAsked(words), true, words)
  for (const words of ['', null, 'make it shorter', 'Make this deck bolder: bigger headlines, stronger color, more surprising camera moves.', 'remove the pictures', 'no pictures please', "don't show any photos", 'without pictures', 'show the big picture first', 'give a clear picture of our revenue', 'put no images in'])
    assert.equal(deckPicturesAsked(words), false, String(words))
  for (const kind of ['brief', 'subject']) {
    for (const words of ['foxes with pictures', 'the coast, with some nice photos', 'our trip plus photos of the boat', 'a talk about foxes, with a photo for each step']) assert.equal(deckPicturesAsked(words, { kind }), true, `${kind}: ${words}`)
    for (const words of ['our Q3 plan', 'the history of photography', 'How to add photos to a listing', 'working with images', 'What is wrong with photos on our site', 'for the board, keep it short, no pictures']) assert.equal(deckPicturesAsked(words, { kind }), false, `${kind}: ${words}`)
  }
})

test('Ask Slatebox hands the wish on with the request, only where the museums are on; everything else is sent as before', async () => {
  const brief = (words) => matchSharePresent(words)?.params?.brief
  const WISHES = { 'make a presentation with pictures': 'with pictures', 'create slides with photos of foxes': 'with photos of foxes', 'make a presentation with photos about foxes': 'foxes, with pictures', 'make a presentation about foxes with pictures': 'foxes with pictures' }
  const OTHERS = ['make a presentation', 'make a presentation about foxes', 'make a presentation in the neon style', 'make a presentation about working with photos']
  globalThis.Meteor = Meteor // (the page's own words are read with the page's settings)
  Meteor.settings = PLAIN
  const before = [...Object.keys(WISHES), ...OTHERS].map(brief)
  assert.deepEqual(before.slice(0, 2), [undefined, undefined])
  Meteor.settings = { ...PLAIN, pictureSearch: { museums: true } }
  for (const [words, sent] of Object.entries(WISHES)) { assert.equal(brief(words), sent, words); assert.equal(deckPicturesAsked(sent, { kind: 'brief' }), true, sent) }
  assert.deepEqual(OTHERS.map(brief), before.slice(4))
  assert.equal(withPictures('never with pictures'), '')
})
beforeEach(() => { googleKey = true })
