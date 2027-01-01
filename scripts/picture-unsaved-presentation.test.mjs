// A presentation's pictures are charged when the presentation is saved, with the pictures that are in it (owner, 2026-12-28: no picture,
// no charge). One that can't be saved leaves nobody with a picture: neither its plan, nor its pictures, nor the searches for them are
// charged, and the words say so. Through the app's own method and the real meter: only the model, the image service, Google and the store
// are stand-ins.
import './fixtures/before-google-ends.mjs'
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test, { afterEach, beforeEach } from 'node:test'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { chargeMade, chargeProviderCall, giveBackSearches, installMeter, runAIAction, runSearches } from '../web/app/server/metering/context.mjs'
import { FIXED_PRICES } from '../web/app/server/metering/prices.mjs'

const START = 5_000_000
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const FOUND = { link: 'https://example.org/a.jpg', title: 'A', displayLink: 'example.org', image: { width: 200, height: 100, thumbnailLink: 'https://example.org/t.jpg', contextLink: 'https://example.org' } }
let w, made, searches, found, slow, plans, googleKey, copies, away, slowCopy, says
const ASKED = 42_000 // (a plan's 40,000 and the balance's five percent)
const reply = (body) => ({ ok: true, status: 200, headers: new Map(), json: async () => body, text: async () => JSON.stringify(body) })
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
meteor.mock('node-fetch', { default: async (url) => {
  if (String(url).includes('customsearch')) { searches += 1; return reply(found ? { items: [FOUND], queries: {} } : { queries: {} }) }
  made += 1
  await slow(made)
  return reply({ artifacts: [{ base64: PNG, finishReason: 'SUCCESS' }] })
} })
const stand = (key, given = {}) => {
  const file = ['', '.js', '.mjs'].map((ext) => new URL(`../web/app/${key}${ext}`, import.meta.url)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url))
  const names = [...readFileSync(file, 'utf8').matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1])
  meteor.mock(key, { ...Object.fromEntries(names.map((name) => [name, () => null])), ...given })
}
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/pictures/meteor', { openPictures: { search: async () => ({ records: [], more: false }), articles: async () => new Map() }, keepPicture: async () => null, dropPicture: async () => {}, copiesLeft: async () => 60 })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
const usage = { inputTokens: 9000, outputTokens: 3000, totalTokens: 12_000 }
meteor.mock('server/methods/ai/req', { default: async () => { await chargeProviderCall({ ref: `plan-${plans += 1}`, model: 'claude-sonnet-4-5', provider: 'anthropic', usage, costMicros: 40_000 }); if (away) throw new Error('the agent is away'); return plan() } })
meteor.mock('server/methods/ai/ai-settings', {
  auxCredential: async (kind) => (kind === 'google-cse' ? googleKey ? { apiKey: 'test', model: 'test' } : null : kind === 'stability' ? { apiKey: 'test' } : null),
  aiSettings: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch,
})
stand('server/metering/meteor', { bills: new Proxy({}, { get: (_target, name) => (...args) => w.bills[name](...args) }), meterSettings: async () => structuredClone(DEFAULT_METERING), meterOn: () => true })
// (a found picture is fetched and copied)
stand('server/common/safe-fetch.mjs', { fetchPublicImage: async () => (await slowCopy(), copies ? { bytes: Buffer.from(PNG, 'base64'), contentType: 'image/png' } : null) })
const { Meteor, db } = meteor
Meteor.settings = { public: { env: 'dev' }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
const { createPresentationFor, deckRequestFor } = await import('../web/app/server/methods/presentations.js')

const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80 }, relationships: { associations: [] } })
const NOTES = [note('a', 'Lighthouse', 0, 0), note('b', 'Harbor', 300, 0), note('c', 'Volcano', 0, 300), note('d', 'Next steps', 300, 300)]
const plan = () => ({ json: { content: [{ type: 'tool_use', id: 't1', input: {
  name: 'Coast', description: 'The coast', opening: 'All of it', closing: 'That is all', style: 'editorial', title: 'Our coast', cover: { query: 'lighthouse', prompt: 'a lighthouse', why: 'the topic' },
  segments: [{ nodeIds: ['a', 'b'], narrative: 'Why', duration: 3000, layout: 'split', image: { query: 'harbor', prompt: 'a harbor', why: 'where it is' } }, { nodeIds: ['c', 'd'], narrative: 'What next', duration: 3000, layout: 'group' }], ...says,
} }] } })
const layout = JSON.stringify({ nodes: NOTES.map(({ options: o }) => ({ nodeId: o.id, description: o.text, metrics: { rotation: 0, bbox: { x: o.xPos, y: o.yPos, width: 160, height: 80 } }, childrenNodes: [] })) })
const present = (more = {}) => meteor.call('presentations.analyze', { userId: 'u1' }, { slate: { shareId: 'coast', name: 'Coast' }, presentationData: layout, ...more })
const WISH = { refinementMessage: 'Make it bolder and add a picture of a lighthouse' }
// (the day's free ones as the server itself counts them: server/design/meteor.js freeTries, never a stand-in, so that taking them out is seen here)
const triesToday = async () => (await db.designRuns.findOne({ _id: `unmade:u1:${new Date().toISOString().slice(0, 10)}` }))?.count ?? 0
const paid = () => START - w.wallet().balanceMicros
const inDeck = async () => { const row = await db.slatePresentations.findOne({ slateShareId: 'coast' }, { sort: { version: -1 } }); return [row?.direction?.cover, ...(row?.direction?.steps ?? []).map((one) => one.image)].filter((one) => one?.url).length }
const pictureCharges = () => [...w.events.values()].filter(({ kind, route }) => kind === 'imageGeneration' && route === 'balance').length
const settled = async () => { for (let i = 0; i < 100 && [...w.holds.values()].some((one) => one.state); i += 1) await wait(10) }
async function unsaved(fn, collections = [db.slatePresentations]) {
  const was = collections.map(({ insertOne, updateOne, insertMany }) => ({ insertOne, updateOne, insertMany })), down = async () => { throw new Error('the database was away') }
  for (const one of collections) Object.assign(one, { insertOne: down, updateOne: down, insertMany: down })
  try { await fn() } finally { collections.forEach((one, i) => Object.assign(one, was[i])) }
}

const { log, warn, error: loud, info } = console
beforeEach(async () => {
  Object.assign(console, { log() {}, warn() {}, error() {}, info() {} })
  made = 0; searches = 0; plans = 0; found = false; googleKey = false; copies = true; away = false; slow = async () => {}; slowCopy = async () => {}; says = {}
  meteor.resetDb()
  await db.users.insertOne({ _id: 'u1', profile: { name: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'coast', userId: 'u1', options: { id: 's1', name: 'Coast' }, nodes: NOTES })
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  w = await meterWorld({ settings, clock: () => NOW, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 } })
  await present()
})
afterEach(() => { installMeter(null); Object.assign(console, { log, warn, error: loud, info }) })

test('saved: the pictures in it are charged, once each, and nothing stays set aside', async () => {
  const before = paid()
  await present(WISH)
  await settled()
  assert.deepEqual([made, await inDeck(), pictureCharges()], [2, 2, 2])
  assert.ok(paid() - before >= 2 * FIXED_PRICES.imageGeneration)
  assert.equal(w.wallet().heldMicros || 0, 0)
})

for (const [how, google] of [['no search', false], ['with Google searches that found nothing', true]]) {
  test(`it can't be saved, ${how}: neither the plan nor its two pictures are charged, and the words say so`, async () => {
    googleKey = google
    const before = paid()
    await unsaved(() => assert.rejects(present(WISH), (error) => /could not save this presentation.*Nothing was charged\./.test(error.reason)))
    await settled()
    assert.deepEqual([made, pictureCharges()], [2, 0], 'two were made, and nobody has them')
    assert.equal(paid() - before, 0)
    assert.equal(w.wallet().heldMicros || 0, 0)
  })
}

test('a change somebody asked for: what it cost is open until the new version is saved, and stays then', async () => {
  const before = paid(), { insertOne } = db.slatePresentations, change = () => w.events.get(`plan-${plans}`)
  let open
  db.slatePresentations.insertOne = async function insert(...args) { open = change()?.open; return insertOne.apply(this, args) }
  says = { changes: true, reply: 'It is bolder now.', title: 'OUR COAST' }
  try { assert.equal((await present({ refinementMessage: 'Make it bolder' })).version, 2) } finally { db.slatePresentations.insertOne = insertOne }
  await settled()
  assert.ok(open, 'a server that stops before it is saved gives it back')
  assert.equal(change().open, undefined)
  assert.deepEqual([paid() - before, await triesToday()], [ASKED, 0])
})

test('an answer that changes nothing costs nothing, a few times a day, and then counts; one that fails never does', async () => {
  const before = paid(), decks = () => db.slatePresentations.countDocuments({ slateShareId: 'coast' }), was = await decks()
  says = { changes: false, reply: 'A note cannot drive off the slate.' }
  for (let day = 1; day <= 5; day += 1) {
    const { unchanged, reply } = await present({ refinementMessage: 'Make it drive off' })
    assert.deepEqual([unchanged, reply], [true, 'Nothing was changed. A note cannot drive off the slate.'], 'and not a word on cost')
    await settled()
    assert.deepEqual([paid() - before, await triesToday()], [0, day])
  }
  const sixth = await present({ refinementMessage: 'Make it drive off' })
  await settled()
  assert.deepEqual([sixth.unchanged, paid() - before, await triesToday()], [true, ASKED, 5])
  assert.equal(w.events.get(`plan-${plans}`).open, undefined, 'they have their answer')
  away = true
  await assert.rejects(present({ refinementMessage: 'Make it bolder' }))
  await settled()
  assert.deepEqual([paid() - before, await triesToday(), await decks(), w.wallet().heldMicros || 0], [ASKED, 5, was, 0])
})

test('it can\'t be saved, and Google had found its pictures: the searches come back too', async () => {
  googleKey = true
  found = true
  const before = paid()
  await unsaved(() => assert.rejects(present(WISH), (error) => /Nothing was charged\./.test(error.reason)))
  await settled()
  assert.ok(searches > 0)
  assert.equal(paid() - before, 0)
})

// "Nothing was charged." is a promise: it is said once the money is back, never before
for (const step of ['takeEventBack', 'creditBack']) {
  test(`it can't be saved, and what it cost can't go back either (${step}): they read that it wasn't saved, and nothing about cost`, async () => {
    const before = paid()
    w.io[step] = async () => { throw new Error('the database was away') }
    let told
    await unsaved(() => present(WISH).then(() => assert.fail('it was saved'), (error) => { told = error }))
    await settled()
    assert.ok(paid() > before, 'the money is still gone')
    assert.deepEqual([told.error, told.reason], ['presentation-not-saved', 'Slatebox could not save this presentation. Try again.'])
  })
}

test('a search inside a request that goes on, whose refund fails, is not said to be back', async () => {
  await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async () => {
    let group
    await runSearches({ kind: 'imageSearch', feature: 'image-search', userId: 'u1', estimateMicros: FIXED_PRICES.imageSearch }, async (one) => {
      group = one
      await chargeMade({ ref: 'a-search', kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch }, async () => ['one'])
    })
    assert.equal(w.events.get('a-search').route, 'balance')
    const { takeEventBack } = w.io
    w.io.takeEventBack = async () => { throw new Error('the database was away') }
    assert.equal(await giveBackSearches(group), false)
    w.io.takeEventBack = takeEventBack
  })
})

test('it can\'t be saved on their own key, for staff, where nothing is metered, or inside a request that goes on: they read that it wasn\'t saved, and nothing about cost', async () => {
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  settings.ownKeys = true
  const world = (more) => meterWorld({ settings, clock: () => NOW, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, ...more })
  const create = () => createPresentationFor({ userId: 'u1', shareId: 'coast', brief: 'the coast' })
  const roads = {
    'their own key': [{ keys: { ai: true } }, create],
    staff: [{ person: { staff: true } }, create],
    'inside a request that goes on': [{}, () => runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, create)],
    'nothing is metered': [null, create],
  }
  for (const [road, [more, make]] of Object.entries(roads)) {
    if (more) w = await world(more)
    else installMeter(null)
    let told
    await unsaved(() => make().then(() => assert.fail('it was saved'), (error) => { told = error }))
    assert.deepEqual([told.error, told.reason], ['presentation-not-saved', 'Slatebox could not save this presentation. Try again.'], road)
  }
})

test('Google found pictures: one that is copied is charged for its searches; when none can be copied they are not, only what was made instead', async () => {
  const searched = () => [...w.events.values()].filter(({ kind, route }) => kind === 'imageSearch' && route === 'balance').length
  googleKey = true
  found = true
  await present(WISH)
  await settled()
  assert.deepEqual([made, searched() > 0, pictureCharges()], [0, true, 0])
  const had = searched()
  copies = false
  await db.slatePresentations.deleteMany({})
  await present(WISH)
  await settled()
  assert.deepEqual([made, searched(), pictureCharges(), w.wallet().heldMicros || 0], [2, had, 2, 0])
})

// create_presentation and Ask Slatebox run the whole presentation inside a request that goes on afterwards: what its searches cost
// hangs on that one, whoever pays for it, beside what else was searched for in it
for (const [who, own] of [['a balance', false], ['their own key and a balance', true]]) {
  for (const [around, open] of [['a whole request', (fn) => deckRequestFor('u1', fn)], ['a request charged as it goes', (fn) => runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, fn)]]) {
    test(`inside ${around}, ${who}: a presentation that can't be saved, or whose found pictures can't be copied, costs no search; another search does`, async () => {
      const settings = structuredClone(DEFAULT_METERING)
      settings.free.aiMicrosPerMonth = 0
      settings.ownKeys = true
      const begin = async () => { w = await meterWorld({ settings, clock: () => NOW, keys: own ? { ai: true } : {}, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 } }) }
      const searched = () => [...w.events.values()].filter(({ kind, route }) => kind === 'imageSearch' && route === 'balance').map(({ ref }) => ref)
      const create = () => createPresentationFor({ userId: 'u1', shareId: 'coast', brief: 'the coast, with pictures' })
      const another = () => chargeMade({ ref: 'another', kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch }, async () => ['one'])
      googleKey = true
      found = true
      await begin()
      await open(async () => { await create(); await another() })
      await settled()
      assert.ok(searches > 0 && searched().length > 1, 'saved with them: they are charged')
      await db.slatePresentations.deleteMany({})
      await begin()
      searches = 0
      await unsaved(() => open(async () => { await another(); await assert.rejects(create()); await another().catch(() => {}) }))
      await settled()
      assert.ok(searches > 0)
      assert.deepEqual([searched(), pictureCharges(), w.wallet().heldMicros || 0], [['another'], 0, 0], 'not saved')
      await begin()
      searches = 0
      copies = false
      await open(async () => { await another(); await create() })
      await settled()
      assert.ok(searches > 0)
      assert.deepEqual([searched(), w.wallet().heldMicros || 0], [['another'], 0], 'none could be copied')
      assert.equal(paid(), [...w.events.values()].reduce((sum, event) => sum + (event.chargeMicros || 0), 0), 'the balance and the list agree')
    })
  }
}

test('another picture for a step: its search is charged when the change is saved, and comes back when it can\'t be', async () => {
  googleKey = true
  found = true
  const row = await db.slatePresentations.findOne({ slateShareId: 'coast' }, { sort: { version: -1 } })
  const another = () => meteor.call('presentations.update', { userId: 'u1' }, { presentationId: row._id, picture: { slot: 0, action: 'next' } })
  const before = paid()
  await unsaved(() => assert.rejects(another(), /database was away/))
  assert.ok(searches > 0, 'it was searched for')
  assert.deepEqual([paid() - before, w.wallet().heldMicros || 0], [0, 0])
  await another()
  assert.ok(paid() > before)
})

test('another picture for a step, and the presentation is deleted while it is looked for: its search is not charged', async () => {
  googleKey = true
  found = true
  const row = await db.slatePresentations.findOne({ slateShareId: 'coast' }, { sort: { version: -1 } }), before = paid(), { find } = db.slatePresentations
  let gone = false
  // (the read right before it is saved is the first one after the search)
  db.slatePresentations.find = (...args) => {
    if (searches === 0 || gone) return find.apply(db.slatePresentations, args)
    gone = true
    return find.call(db.slatePresentations, { _id: 'deleted' })
  }
  try { await meteor.call('presentations.update', { userId: 'u1' }, { presentationId: row._id, picture: { slot: 0, action: 'next' } }) } finally { db.slatePresentations.find = find }
  await settled()
  assert.deepEqual([gone, searches > 0, paid() - before, w.wallet().heldMicros || 0], [true, true, 0, 0])
})

test('two pictures that come late are charged once they are in the saved presentation', async () => {
  // (the time for pictures is 7 seconds)
  slow = async () => { await wait(7600) }
  const before = paid()
  await present(WISH)
  assert.deepEqual([made, await inDeck(), paid() - before > 0, pictureCharges()], [2, 0, true, 0], 'saved without them, and they are not charged yet')
  // (a database that takes a moment to answer, as a real one does: the two are saved at the same time)
  const { find } = db.slatePresentations
  db.slatePresentations.find = (...args) => { const rows = find.apply(db.slatePresentations, args), { toArray } = rows; rows.toArray = async () => { const all = await toArray.call(rows); await wait(40); return all }; return rows }
  for (let i = 0; i < 200 && await inDeck() < 2; i += 1) await wait(20)
  await settled()
  db.slatePresentations.find = find
  assert.deepEqual([await inDeck(), pictureCharges()], [2, 2], 'both are in it, neither lost to the other')
})

// Somebody saves the presentation at the very moment a late picture is written into it: it is written again, into what they saved,
// and paid for once; where it can't get in, nobody pays for it. between: what happens right before a late picture is written.
const LATE_WRITES = {
  'somebody saves in between, once': { between: async (write, tries) => { if (tries === 1) await write({ $set: { name: 'Their name', saveMark: 'theirs' } }) }, there: 2, wrote: 3 },
  'somebody saves in between, every time': { between: async (write, tries) => { await write({ $set: { name: 'Their name', saveMark: `theirs-${tries}` } }) }, there: 0 },
  'it is deleted in between': { between: async () => { await db.slatePresentations.deleteMany({}) }, there: 0 },
  'its pictures\' places are taken out in between': { between: async (write, tries) => { if (tries === 1) await write({ $set: { 'direction.cover': null, 'direction.steps': [], saveMark: 'theirs' } }) }, there: 0 },
}
for (const [what, { between, there, wrote }] of Object.entries(LATE_WRITES)) {
  test(`two pictures that come late, and ${what}: ${there ? 'both are in it, each paid for once' : 'none is in it, and none is charged'}`, async () => {
    slow = async () => { await wait(7600) }
    await present(WISH)
    assert.deepEqual([made, await inDeck(), pictureCharges()], [2, 0, 0], 'saved without them')
    const { updateOne } = db.slatePresentations
    let tries = 0
    db.slatePresentations.updateOne = async (where, change, ...more) => {
      if (change?.$set?.direction) { tries += 1; await between((theirs) => updateOne.call(db.slatePresentations, { _id: where._id }, theirs), tries) }
      return updateOne.call(db.slatePresentations, where, change, ...more)
    }
    try {
      for (let i = 0; i < 1500 && [...w.holds.values()].some((one) => one.state); i += 1) await wait(20)
      await wait(100)
    } finally { db.slatePresentations.updateOne = updateOne }
    assert.ok(wrote ? tries === wrote : tries > 0, `written ${tries} times`)
    assert.deepEqual([await inDeck(), pictureCharges(), w.wallet().heldMicros || 0], [there, there, 0])
    if (there) assert.equal((await db.slatePresentations.findOne({ slateShareId: 'coast' }, { sort: { version: -1 } })).name, 'Their name', 'what they saved is still there')
  })
}

// The same for pictures Google found: its searches are charged when one of their pictures is in the presentation, and else go back, once.
const FOUND_LATE = {
  'nobody touches it': { there: 2 },
  'one of them has no place any more': { between: async (write, tries) => { if (tries === 1) await write({ $set: { 'direction.cover': null, saveMark: 'theirs' } }) }, there: 1 },
  'it is deleted in between': { between: async () => { await db.slatePresentations.deleteMany({}) }, there: 0 },
  'their places are taken out in between': { between: LATE_WRITES["its pictures' places are taken out in between"].between, there: 0 },
}
const ROADS = {
  'on its own': (fn) => fn(),
  'inside a whole request': (fn) => deckRequestFor('u1', fn),
  'inside a request charged as it goes': (fn) => runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, fn),
}
for (const [road, open] of Object.entries(ROADS)) for (const [what, { between, there }] of Object.entries(FOUND_LATE)) {
  test(`two found pictures that come late, ${road}, and ${what}: ${there ? 'their searches are charged' : 'no search is charged'}`, async () => {
    googleKey = found = true
    slowCopy = async () => { await wait(7600) }
    const { updateOne } = db.slatePresentations, given = []
    const { creditBack } = w.io
    w.io.creditBack = async (...args) => { given.push(1); return creditBack(...args) }
    let tries = 0
    db.slatePresentations.updateOne = async (where, change, ...more) => {
      if (change?.$set?.direction && searches > 0) { tries += 1; await between?.((theirs) => updateOne.call(db.slatePresentations, { _id: where._id }, theirs), tries) }
      return updateOne.call(db.slatePresentations, where, change, ...more)
    }
    const searched = () => [...w.events.values()].filter(({ kind, route }) => kind === 'imageSearch' && route === 'balance').length
    try {
      await open(() => createPresentationFor({ userId: 'u1', shareId: 'coast', brief: 'the coast, with pictures' }))
      assert.deepEqual([searches > 0, await inDeck()], [true, 0], 'saved without them')
      for (let i = 0; i < 1500 && (tries === 0 || [...w.holds.values()].some((one) => one.state)); i += 1) await wait(20)
      await wait(400)
    } finally { db.slatePresentations.updateOne = updateOne }
    assert.deepEqual([await inDeck(), searched() > 0, w.wallet().heldMicros || 0, made], [there, there > 0, 0, 0])
    assert.equal(paid(), [...w.events.values()].reduce((sum, event) => sum + (event.chargeMicros || 0), 0), 'the balance and the list agree: nothing went back twice')
  })
}

// While the agent is away, Present makes a presentation from the notes as they are, and the next one takes its place. One that somebody
// made their own while the pictures were looked for stays as they left it: the pictures are in no presentation, so nobody pays.
const TOPICS = ['Lighthouse keepers', 'Harbor traffic', 'Volcano trails', 'Island ferries'], tie = (to) => ({ childId: to, activeNode: true, id: `l-${to}` })
const GROUPED = [{ ...note('r', 'Our coast', 1200, 1200), relationships: { associations: TOPICS.map((_topic, g) => tie(`g${g}`)) } }, ...TOPICS.flatMap((topic, g) => {
  const x = (g % 2) * 2400, y = g > 1 ? 2400 : 0
  return [{ ...note(`g${g}`, topic, x, y), relationships: { associations: [tie(`g${g}a`), tie(`g${g}b`)] } }, note(`g${g}a`, `${topic} in summer`, x + 200, y + 300), note(`g${g}b`, `${topic} in winter`, x + 400, y + 300)]
})]
const MEANWHILE = {
  'nobody touches it': { kept: true },
  'somebody renames it': { set: { name: 'Their name' }, kept: true },
  'somebody edits it by hand': { set: { automatic: false, viewpointsManuallyChanged: { updated: [{ index: 0 }], deleted: [] } } },
  'somebody publishes it': { set: { isPublished: true } },
  'somebody deletes it': { gone: true },
}
for (const [how, google] of [['generated', false], ['found', true]]) for (const [what, { set, gone, kept }] of Object.entries(MEANWHILE)) {
  test(`the agent is away, its pictures are ${how}, and ${what} meanwhile: ${kept ? 'they are in it and charged once' : 'they are in none, and nothing is charged'}`, async () => {
    googleKey = found = google
    away = true
    await db.slates.insertOne({ _id: 's2', shareId: 'island', userId: 'u1', options: { id: 's2', name: 'Island' }, nodes: GROUPED })
    const create = (more) => createPresentationFor({ userId: 'u1', shareId: 'island', ...more }), row = () => db.slatePresentations.findOne({ slateShareId: 'island' })
    await create()
    const was = await row(), before = paid(), { updateOne } = db.slatePresentations
    assert.equal(was.automatic, true)
    let writes = 0
    db.slatePresentations.updateOne = async (where, change, ...more) => {
      if (change?.$set?.planVersion && (writes += 1) === 1) {
        if (set) await updateOne.call(db.slatePresentations, { _id: was._id }, { $set: { ...set, saveMark: 'theirs' } })
        if (gone) await db.slatePresentations.deleteMany({ _id: was._id })
      }
      return updateOne.call(db.slatePresentations, where, change, ...more)
    }
    try { await create({ inApp: true, brief: 'Add a picture of a lighthouse and a picture of the harbor' }) } finally { db.slatePresentations.updateOne = updateOne }
    await settled()
    assert.ok(writes > 0 && made + searches > 0, 'pictures were asked for, and it was about to be saved')
    const now = await row(), there = [now?.direction?.cover, ...(now?.direction?.steps ?? []).map((one) => one.image)].filter((one) => one?.url).length
    const bills = [...w.events.values()].filter(({ kind, route }) => (kind === 'imageGeneration' || kind === 'imageSearch') && route === 'balance').length
    assert.deepEqual([there, bills, w.wallet().heldMicros || 0], kept ? [2, 2, 0] : [0, 0, 0])
    assert.equal(paid() > before, Boolean(kept))
    assert.equal(await db.slatePresentations.countDocuments({ slateShareId: 'island' }), gone ? 0 : 1)
  })
}

test('pictures that come late, of a presentation that could not be saved: never charged', async () => {
  slow = async () => { await wait(7600) }
  const before = paid()
  await unsaved(async () => {
    await assert.rejects(present(WISH))
    await wait(1200)
  })
  await settled()
  assert.deepEqual([made, paid() - before, pictureCharges(), w.wallet().heldMicros || 0], [2, 0, 0, 0])
})

test('the presentation is saved and what comes after it fails: the person is told nothing was charged, and that is so', async () => {
  const before = paid()
  await unsaved(() => assert.rejects(present(WISH), (error) => /Nothing was charged\./.test(error.reason)), [db.slatePresentationConversations])
  await settled()
  assert.deepEqual([paid() - before, pictureCharges()], [0, 0])
})
