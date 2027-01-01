// A presentation never pulls in searched or generated pictures by itself (the owner's rule): only where a person or their agent
// asks for them in plain words, or the operator turned them on for every presentation (pictureSearch.presentations). Each way one
// is planned: Present, Present again, a refinement, Ask Slatebox's own, an agent's create_presentation. Without either: no search at
// Google, none in the open collections, none generated. Pictures it already had stay.
import './fixtures/before-google-ends.mjs'
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const asked = { google: [], made: [], museums: [], articles: [] }, answers = []
let googleKey = true, googleHas = true
const FOUND = { link: 'https://example.org/a.jpg', title: 'A', displayLink: 'example.org', image: { width: 200, height: 100, thumbnailLink: 'https://example.org/t.jpg', contextLink: 'https://example.org' } }
const reply = (body) => ({ ok: true, status: 200, headers: new Map(), json: async () => body, text: async () => JSON.stringify(body) })
meteor.mock('node-fetch', { default: async (url) => {
  if (String(url).includes('stability')) { asked.made.push(String(url)); return reply({ artifacts: [{ base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }] }) }
  asked.google.push(String(url)); return reply(googleHas ? { items: [FOUND], queries: {} } : { queries: {} })
} })
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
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
  aiSettings: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch,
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
const plan = (more = {}) => ({ json: { content: [{ type: 'tool_use', id: 't1', input: { ...more,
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
const present = (more = {}, answer = plan()) => { answers.push(answer); return meteor.call('presentations.analyze', { userId: 'ana' }, { slate: { shareId: 'coast', name: 'Coast' }, presentationData: JSON.stringify(layout()), ...more }) }
const create = (more = {}, answer = plan()) => { answers.push(answer); return createPresentationFor({ userId: 'ana', shareId: 'coast', ...more }) }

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
  for (const keys of [true, false]) test(`${name}, nobody asked for pictures, ${keys ? 'with' : 'without'} Google's keys: none searched or generated, unless the operator turned them on for every presentation`, async () => {
    googleKey = keys
    const none = { museums: [], google: [], made: 0 }
    for (const settings of [null, { museums: true }, { museums: true, ...OPENVERSE }, { museums: true, wikipedia: true }, { museums: true, studentsAndAgents: true }, { museums: true, presentations: false }, { museums: true, presentations: 'true' }, { wikipedia: true }]) {
      const today = await run(door, 'plain', settings)
      assert.deepEqual({ museums: today.museums, google: today.google, made: today.made }, none, JSON.stringify(settings))
      assert.ok(today.pictures.every((one) => !one?.url), `no picture in it: ${JSON.stringify(settings)}`)
    }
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

test('pictures a presentation already has stay when a later change asks for none, and nothing new is searched for', async () => {
  googleKey = true
  await fresh({ museums: true, ...OPENVERSE }); await quiet(() => present({ refinementMessage: 'Make it bolder and add a picture of a lighthouse' }))
  const had = (await kept()).direction
  const urls = (direction) => [direction?.cover, ...(direction?.steps ?? []).map((one) => one.image)].map((one) => one?.url).filter(Boolean)
  assert.ok(urls(had).length > 0, 'it was asked for pictures and has some')
  clear(); await quiet(() => present({ refinementMessage: 'Make it bolder' }))
  assert.deepEqual({ museums: asked.museums, google: asked.google, made: asked.made }, { museums: [], google: [], made: [] })
  assert.deepEqual(urls((await kept()).direction), urls(had))
})

test('the planner may point at the words that ask for pictures; code takes them only where they stand in what the person typed', async () => {
  googleKey = true
  const said = 'I think step 2 would love some pictures of the harbor'
  await fresh(null); await quiet(() => present()); clear()
  const pointed = await quiet(() => present({ refinementMessage: said }, plan({ pictureWish: { wants: 'yes', quote: 'would love some pictures of the harbor' } })))
  assert.ok(asked.google.length > 0, 'its quote stands in the person\'s words: searched')
  assert.equal(pointed.picturesHint, undefined)
  await fresh(null); await quiet(() => present()); clear()
  const made = await quiet(() => present({ refinementMessage: said }, plan({ pictureWish: { wants: 'yes', quote: 'add pictures of the harbor' } })))
  assert.deepEqual({ google: asked.google, made: asked.made }, { google: [], made: [] }, 'a quote of its own words: nothing')
  assert.match(made.picturesHint ?? '', /add photos/, 'and the person is told how to get some')
  await fresh(null); await quiet(() => present()); clear()
  const no = await quiet(() => present({ refinementMessage: 'add photos, or rather don\'t bother with photos' }, plan({ pictureWish: { wants: 'no' } })))
  assert.deepEqual({ google: asked.google, made: asked.made }, { google: [], made: [] }, 'the planner\'s no stands')
  assert.equal(no.picturesHint, undefined, 'nobody who wants none is told how to get some')
  for (const words of ['Make it bolder', 'no pictures please']) {
    await fresh(null); await quiet(() => present())
    assert.equal((await quiet(() => present({ refinementMessage: words }, plan({ pictureWish: { wants: 'unclear' } })))).picturesHint, undefined, words)
  }
  await fresh(null); await quiet(() => present())
  assert.match((await quiet(() => present({ refinementMessage: 'pictures maybe?' }, plan({ pictureWish: { wants: 'unclear' } })))).picturesHint ?? '', /add photos/, 'unclear')
})

test('a wish for one step finds a picture for that step only; a no finds none, and the slots stay for a person\'s own press', async () => {
  googleKey = true
  const said = 'I think step 2 needs a photo of the harbor'
  // which of the plan's pictures were searched for (a query may be searched more than once, with words of its own added)
  const searched = () => [...new Set(asked.google.map((url) => new URL(url).searchParams.get('q')).map((q) => ['harbor', 'lighthouse'].find((one) => q.includes(one)) ?? q))].sort()
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: said }, plan({ pictureWish: { wants: 'yes', quote: 'step 2 needs a photo of the harbor', steps: [0] } })))
  assert.deepEqual(searched(), ['harbor'], 'its step only, not the cover')
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: said }, plan({ pictureWish: { wants: 'yes', quote: 'step 2 needs a photo of the harbor', steps: [0, -1] } })))
  assert.deepEqual(searched(), ['harbor'], 'never more steps than the words name')
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: said }, plan({ pictureWish: { wants: 'yes', quote: 'step 2 needs a photo of the harbor' } })))
  assert.deepEqual(searched(), [], 'one plain step and none told: code places it on step 2, which has no picture planned')
  await fresh(null); await quiet(() => present()); clear()
  const lost = await quiet(() => present({ refinementMessage: 'add photos to steps 1 to 2' }, plan({ pictureWish: { wants: 'yes', quote: 'add photos to steps 1 to 2' } })))
  assert.deepEqual(searched(), [], 'steps meant and none told: nothing new')
  assert.match(lost.picturesHint ?? '', /couldn't tell which steps/, 'and the person hears it')
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: 'add photos to steps 1 to 2' }, plan({ pictureWish: { wants: 'yes', quote: 'add photos to steps 1 to 2', steps: [0, 1, -1] } })))
  assert.deepEqual(searched(), ['harbor', 'lighthouse'], 'a stretch: every step the planner names')
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: 'add photos of the coast' }, plan({ pictureWish: { wants: 'yes', quote: 'add photos of the coast' } })))
  assert.deepEqual(searched(), ['harbor', 'lighthouse'], 'no step named: wherever the plan puts them')
  await fresh(null); await quiet(() => present()); clear()
  await quiet(() => present({ refinementMessage: 'photos? nah, leave them out' }, plan({ pictureWish: { wants: 'no' } })))
  const direction = (await kept())?.direction
  assert.deepEqual(searched(), [])
  assert.ok(direction?.cover?.query && !direction.cover.url, 'the cover keeps its query, unfound: "another picture" can still find one')
  assert.ok((direction?.steps ?? []).some((step) => step.image?.query === 'harbor' && !step.image.url), 'and the step\'s')
})

test('what was decided is logged before any search, for a preview too, without the person\'s words', async () => {
  const said = []
  const spy = (fn) => quiet(() => { console.info = (...line) => { said.push(line.join(' ')) }; return fn() })
  await fresh(null); await quiet(() => present())
  await spy(() => create({ brief: 'I think step 2 needs a photo of the harbor', preview: true }, plan({ pictureWish: { wants: 'yes', quote: 'step 2 needs a photo of the harbor', steps: [0] } })))
  const line = said.find((one) => one.startsWith('[presentations] pictures'))
  assert.ok(line, 'logged')
  const told = JSON.parse(line.slice('[presentations] pictures '.length))
  assert.deepEqual({ wants: told.wants, held: told.held, steps: told.steps, asked: told.asked, places: told.places }, { wants: 'yes', held: true, steps: [0], asked: true, places: [0] })
  assert.ok(!line.includes('harbor'), 'no words of theirs')
  said.length = 0
  await spy(() => present({ refinementMessage: 'Make it bolder' }))
  assert.ok(!said.some((one) => one.startsWith('[presentations] pictures')), 'no picture words: nothing logged')
})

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

test('Ask Slatebox hands the wish on with the request, wherever it runs; everything else is sent as before', async () => {
  const brief = (words) => matchSharePresent(words)?.params?.brief
  const WISHES = { 'make a presentation with pictures': 'with pictures', 'create slides with photos of foxes': 'with photos of foxes', 'make a presentation with photos about foxes': 'foxes, with pictures', 'make a presentation about foxes with pictures': 'foxes with pictures', 'create slides about our trip and add photos': 'our trip and add photos', 'make a presentation, and find pictures for it': 'make a presentation, and find pictures for it', 'make a presentation, please fetch some photos': 'make a presentation, please fetch some photos' }
  const OTHERS = ['make a presentation', 'make a presentation about foxes', 'make a presentation in the neon style', 'make a presentation about working with photos']
  globalThis.Meteor = Meteor // (the page's own words are read with the page's settings)
  Meteor.settings = PLAIN
  const before = OTHERS.map(brief)
  for (const settings of [PLAIN, { ...PLAIN, pictureSearch: { museums: true } }]) {
    Meteor.settings = settings
    for (const [words, sent] of Object.entries(WISHES)) { assert.equal(brief(words), sent, words); assert.equal(deckPicturesAsked(sent, { kind: 'brief' }), true, sent) }
    assert.deepEqual(OTHERS.map(brief), before)
  }
  assert.equal(withPictures('never with pictures'), '')
})
test('Google is asked for public domain pictures alone, as its answer names neither a maker nor a license; where it has none the museums are asked, and else that is said', async (t) => {
  t.after(() => { googleHas = true })
  const rights = () => [...new Set(asked.google.map((url) => new URL(url).searchParams.get('rights')))]
  const wish = () => quiet(() => create({ inApp: true, brief: 'the coast, with pictures' }))
  const another = async () => { const row = await kept(); return quiet(() => meteor.call('presentations.update', { userId: 'ana' }, { presentationId: row._id, picture: { slot: 0, action: 'next' } })).then(() => null, ({ reason }) => reason) }
  for (const settings of [undefined, { museums: true }]) {
    googleHas = true
    await fresh(settings)
    await wish()
    assert.ok(asked.google.length > 0, 'Google first')
    assert.deepEqual(rights(), ['cc_publicdomain'], 'a new presentation')
    clear()
    await another()
    assert.deepEqual(rights(), asked.google.length ? ['cc_publicdomain'] : [], 'another picture')
    googleHas = false
    await fresh(settings)
    await wish()
    assert.ok(asked.google.length > 0)
    const { direction } = await kept()
    if (settings) {
      assert.ok(asked.museums.length > 0, 'the museums answer')
      assert.match(direction.cover.credit, /CC0 1\.0\. · https:/)
    } else {
      assert.deepEqual([asked.museums.length, direction.cover.source, direction.cover.credit ?? null], [0, 'generated', null], 'one is made, as today, and no credit is claimed')
      assert.equal(await another(), 'No other picture was found for this step. Try drawn art instead.', 'said in words')
    }
  }
})

beforeEach(() => { googleKey = true })
