// The picture methods (web/app/server/methods/images.js) run as Meteor runs them, through the change from Google's Custom
// Search to the open collections (server/pictures): Google answers while a server has its keys and it lasts, its failures and
// its end on 2027-01-01 are made good from the open collections, a server may turn the search off, and only a registered
// person searches or picks. Google and the collections are stand-ins; nothing reaches the network.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { PictureRefused, PicturesUnavailable, UNAVAILABLE } from '../web/app/server/pictures/search.mjs'

const RECORD = { id: 'aic:1', title: 'Lighthouse', by: 'Ada Painter', date: '1880', width: 1686, height: 1001, source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', image: 'https://www.artic.edu/iiif/2/x/full/1686,/0/default.jpg', small: 'data:image/webp;base64,AA', license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } }
const seen = { google: [], open: [], kept: [], charged: [], actions: [] }
let google
let open
let meterRefuses
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('node-fetch', { default: async (url) => { seen.google.push(url); return { json: async () => google() } } })
meteor.mock('server/pictures/meteor', {
  openPictures: { notice: () => null, search: async (asked) => { seen.open.push(asked); return open(asked) } },
  keepPicture: async ({ userId, id, dryRun, careful, limited, name }) => {
    if (id === 'aic:0') throw new PictureRefused('invalid', 'This picture cannot be used.')
    seen.kept.push({ userId, id, dryRun, careful: careful === true, limited, ...(name && { name: name('jpg') }) })
    return { key: 'k', url: 'https://files.slatebox.test/k.jpg', stored: 'https://files.slatebox.test/k.jpg', width: 1686, height: 1001, credit: { id, license: 'CC0 1.0' } }
  },
  dropPicture: async () => {},
})
meteor.mock('server/metering/context', {
  runAIAction: async (action, run) => { seen.actions.push(action); return run() },
  chargeFixed: async (entry) => { if (meterRefuses) throw new meteor.Meteor.Error('payment-required', 'Your credits are used up.'); seen.charged.push(entry) },
  fixedUseOpen: async () => !meterRefuses,
})
meteor.mock('server/methods/ai/ai-settings', { auxCredential: async () => null })
const { pictureForDeck, picturesOpen, searchPictures, pictureForNote, searchPicturesFor, usePicture } = await import('../web/app/server/methods/images.js')
const { Meteor, db } = meteor

const KEYS = { googleImageSearch: { apiKey: 'secret-key', engineKey: 'cx' } }
const person = { userId: 'ada' }
const at = async (iso, run) => {
  const real = Date.now
  Date.now = () => Date.parse(iso)
  try { return await run() } finally { Date.now = real }
}

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ada' }, { _id: 'guest', isAnonymous: true }, { _id: 'pupil', classroom: { student: true } }, { _id: 'joined', teams: [{ id: 't1', role: 'student' }] }])
  for (const list of Object.values(seen)) list.length = 0
  google = () => ({ items: [{ link: 'https://example.org/a.jpg', title: 'A', image: { thumbnailLink: 'https://example.org/t.jpg', width: 9, height: 6 } }], queries: { nextPage: [{}] } })
  open = () => ({ records: [RECORD], more: true })
  meterRefuses = false
  Meteor.settings = { public: {} }
  delete process.env.SLATEBOX_PICTURE_SEARCH
  // the museums' pictures are part of the design studio (design/parts.mjs): on here, as on a server that turned it on
  process.env.SLATEBOX_DESIGN = '1'
  delete process.env.SLATEBOX_DESIGN_PICTURES
})

test('with no key at all, a registered person searches the open collections, counted once, each picture with its license', async () => {
  assert.equal(await meteor.call('images.searchReady', person), true)
  const { items, more } = await meteor.call('images.search', person, { query: 'lighthouse' })
  assert.equal(more, true)
  assert.deepEqual([items[0].id, items[0].thumbnail, items[0].credit.license, items[0].credit.source], ['aic:1', RECORD.small, 'CC0 1.0', RECORD.source])
  assert.equal(seen.google.length, 0)
  assert.deepEqual(seen.charged.map(({ kind, costMicros, model }) => [kind, costMicros, model]), [['imageSearch', 5000, 'open-pictures']])
  assert.deepEqual(seen.actions, [{ feature: 'image-search', kind: 'imageSearch' }])
})

test('a search of the open collections that finds nothing costs nothing', async () => {
  open = () => ({ records: [], more: false })
  assert.deepEqual((await meteor.call('images.search', person, { query: 'zzqx' })).items, [])
  assert.deepEqual([seen.open.length, seen.charged.length], [1, 0])
})

test('Google keeps answering where its keys are set, and stops being asked the day it ends', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  const before = await at('2026-12-31T23:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' }))
  assert.equal(before.items[0].link, 'https://example.org/a.jpg')
  assert.deepEqual([seen.google.length, seen.open.length], [1, 0])
  const after = await at('2027-01-01T00:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' }))
  assert.equal(after.items[0].id, 'aic:1')
  assert.deepEqual([seen.google.length, seen.open.length], [1, 1])
})

test('a search Google fails is answered from the open collections, and is counted once', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  google = () => ({ error: { message: 'This API is no longer available.' } })
  const { items } = await at('2026-12-22T00:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' }))
  assert.equal(items[0].id, 'aic:1')
  assert.deepEqual(seen.charged.map(({ model }) => model), ['google-cse'])
  // a refusal of the meter is the answer, not a reason to search somewhere else
  meterRefuses = true
  await assert.rejects(at('2026-12-22T00:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' })), { error: 'payment-required' })
  assert.equal(seen.open.length, 1)
})

test('the chat and the API search the open collections also while Google answers', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  const { items } = await at('2026-12-22T00:00:00Z', () => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' }))
  assert.equal(items[0].id, 'aic:1')
  assert.equal(seen.google.length, 0)
  assert.equal(seen.actions[0].userId, 'ada')
})

test('turned off, there is no search and nothing is picked; people are told to upload', async () => {
  process.env.SLATEBOX_PICTURE_SEARCH = 'off'
  assert.equal(await meteor.call('images.searchReady', person), false)
  await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'not-configured', reason: /Upload a picture/ })
  await assert.rejects(usePicture({ user: { _id: 'ada' }, id: 'aic:1' }), { error: 'not-configured' })
  assert.deepEqual([seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0])
  delete process.env.SLATEBOX_PICTURE_SEARCH
})

test('a guest or nobody neither searches nor picks', async () => {
  for (const who of [{ userId: 'guest' }, {}]) {
    assert.equal(await meteor.call('images.searchReady', who), false)
    await assert.rejects(meteor.call('images.search', who, { query: 'lighthouse' }), { error: 'register' })
    await assert.rejects(meteor.call('images.use', who, { id: 'aic:1' }), { error: 'register' })
  }
  assert.deepEqual([seen.open.length, seen.kept.length], [0, 0])
})

test('a picked picture is kept for the person who picked it; refusals and failures are plain words, not charged', async () => {
  assert.deepEqual(await meteor.call('images.use', person, { id: 'aic:1' }), { url: 'https://files.slatebox.test/k.jpg', width: 1686, height: 1001, credit: { id: 'aic:1', license: 'CC0 1.0' } })
  assert.equal(seen.kept[0].userId, 'ada')
  await assert.rejects(meteor.call('images.use', person, { id: 'aic:0' }), { error: 'invalid', reason: 'This picture cannot be used.' })
  open = () => { throw new PicturesUnavailable(UNAVAILABLE) }
  await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'search-failed', reason: UNAVAILABLE })
  assert.equal(seen.charged.length, 0)
})

test('on: a picture for a note the agent makes is a strict match, copied and credited, or no picture', async () => {
  Meteor.settings = { ...TURNED_ON, public: {} }
  const made = await pictureForNote({ query: 'lighthouse', userId: 'ada' })
  assert.deepEqual([made.url, made.credit.license, seen.open[0].strict], ['https://files.slatebox.test/k.jpg', 'CC0 1.0', true])
  open = () => ({ records: [], more: false })
  assert.equal(await pictureForNote({ query: 'team meeting', userId: 'ada' }), null)
  assert.equal(await searchPictures({ query: '  ' }), null)
})

// ---- both sides of Google's last day, with the clock set and the keys left in place --------------

const LAST_DAY = [['2026-12-31T23:59:59Z', 'google'], ['2027-01-01T00:00:00Z', 'open'], ['2027-01-02T12:00:00Z', 'open']]
// The operator's word that lets students, agents and presentations use the open collections (pictures/choice.mjs).
const TURNED_ON = { pictureSearch: { studentsAndAgents: true } }
// A student account's words go to no outside search at all, the museums' neither (classroom/outside-search.mjs); a class's
// member with an account of their own searches as anyone does where they are on no class slate.
const joined = { userId: 'joined' }, NO_SLATE = { shareId: null }
async function neverForPupils() {
  const pupil = { _id: 'pupil', classroom: { student: true } }
  assert.equal(await meteor.call('images.searchReady', { userId: 'pupil' }, NO_SLATE), false)
  for (const run of [() => meteor.call('images.search', { userId: 'pupil' }, { query: 'lighthouse', ...NO_SLATE }), () => meteor.call('images.use', { userId: 'pupil' }, { id: 'aic:1', ...NO_SLATE }),
    () => searchPicturesFor(pupil, { query: 'lighthouse' }), () => usePicture({ user: pupil, id: 'aic:1', ...NO_SLATE })]) await assert.rejects(run(), { error: 'classroom_blocked' })
}
const clear = () => { for (const list of Object.values(seen)) list.length = 0 }

test('off, as it is by default: a student, an agent\'s note and a presentation do what they did in 2.70.1, and never reach the open collections', async () => {
  for (const pictureSearch of [undefined, { source: 'auto' }, { source: 'open' }, { studentsAndAgents: false }, { studentsAndAgents: 'true' }]) {
    Meteor.settings = { ...KEYS, public: {}, ...(pictureSearch && { pictureSearch }) }
    clear()
    await at('2026-12-31T23:59:59Z', async () => {
      await neverForPupils()
      assert.equal(await meteor.call('images.searchReady', joined, NO_SLATE), true)
      const { items } = await meteor.call('images.search', joined, { query: 'lighthouse', ...NO_SLATE })
      assert.deepEqual([items[0].link, items[0].id, items[0].credit], ['https://example.org/a.jpg', undefined, undefined])
      // the note keeps the web's own address, with no credit; the deck's search carries its license filter
      assert.deepEqual(await pictureForNote({ query: 'lighthouse', userId: 'ada' }), { url: 'https://example.org/a.jpg', width: 9, height: 6, credit: null })
      await searchPictures({ query: 'lighthouse', limit: 5, filter: '&rights=cc_publicdomain|cc_attribute', strict: true, careful: true, withinMs: 4000 })
    })
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length], [3, 0, 0])
    assert.match(seen.google[1], /&num=1&safe=ACTIVE&/)
    assert.match(seen.google[2], /&num=5&safe=ACTIVE&.*&rights=cc_publicdomain%7Ccc_attribute$/)
    // Google's end is theirs too: no search, nothing charged, and no collection in its place
    clear()
    for (const iso of ['2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z']) await at(iso, async () => {
      await neverForPupils()
      assert.equal(await meteor.call('images.searchReady', joined, NO_SLATE), false)
      await assert.rejects(meteor.call('images.search', joined, { query: 'lighthouse', ...NO_SLATE }), { error: 'not-configured' })
      await assert.rejects(pictureForNote({ query: 'lighthouse', userId: 'ada' }), { error: 'not-configured' })
      await assert.rejects(searchPictures({ query: 'lighthouse', strict: true, careful: true }), { error: 'not-configured' })
      assert.equal(await meteor.call('images.searchReady', person), true, 'everybody else has the open collections')
    })
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
  }
  // a Google failure is not made good from the collections for them either
  Meteor.settings = { ...KEYS, public: {} }
  google = () => ({ error: { message: 'Quota.' } })
  await at('2026-12-22T00:00:00Z', async () => {
    await assert.rejects(meteor.call('images.search', joined, { query: 'lighthouse', ...NO_SLATE }), { error: 'search-failed' })
    await assert.rejects(pictureForNote({ query: 'lighthouse', userId: 'ada' }))
  })
  assert.equal(seen.open.length, 0)
})

test('the agent that draws is offered pictures exactly where a note of its could get one, on both sides', async () => {
  const offered = (userId = 'ada') => picturesOpen({ userId, shareId: null })
  const gets = () => pictureForNote({ query: 'lighthouse', userId: 'ada' }).then(Boolean, () => false)
  for (const studio of ['1', '0']) for (const keys of [KEYS, {}]) for (const pictureSearch of [undefined, { source: 'off' }, { source: 'open' }, TURNED_ON.pictureSearch, { ...TURNED_ON.pictureSearch, source: 'off' }]) {
    process.env.SLATEBOX_DESIGN = studio
    Meteor.settings = { ...keys, public: {}, ...(pictureSearch && { pictureSearch }) }
    for (const [iso] of LAST_DAY) await at(iso, async () => {
      const can = await gets()
      clear()
      assert.equal(await offered(), can, JSON.stringify({ studio, ...Meteor.settings, iso }))
      assert.equal(await offered('pupil'), false, 'a student account\'s words go to no outside search')
      assert.deepEqual([seen.google.length, seen.open.length, seen.charged.length], [0, 0, 0], 'asking whether is not a search')
    })
  }
  process.env.SLATEBOX_DESIGN = '1'
  Meteor.settings = { ...KEYS, public: {} }
  await at('2026-12-22T00:00:00Z', async () => {
    assert.equal(await offered(), true)
    meterRefuses = true
    assert.equal(await offered(), false, 'not where the meter would refuse the search')
  })
})

test('off: someone who is a student in a class and an agent have no pictures.search and can add no picture by its id, on either side', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  const learner = { _id: 'joined', teams: [{ id: 't1', role: 'student' }] }
  for (const [iso] of LAST_DAY) await at(iso, async () => {
    await neverForPupils()
    for (const run of [() => searchPicturesFor(learner, { query: 'lighthouse' }), () => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' }, { careful: true }),
      () => usePicture({ user: learner, id: 'aic:1', ...NO_SLATE }), () => usePicture({ user: { _id: 'ada' }, id: 'aic:1', careful: true }), () => meteor.call('images.use', joined, { id: 'aic:1', ...NO_SLATE })]) {
      await assert.rejects(run(), { error: 'not-configured', reason: /not turned on for student accounts and agents/ })
    }
  })
  assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
})

test('on: the panel moves from Google to the museums by itself; someone who is a student in a class gets only labeled pictures on both sides, a student account none', async () => {
  Meteor.settings = { ...KEYS, ...TURNED_ON, public: {} }
  for (const [iso, source] of LAST_DAY) {
    clear()
    await at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' }))
    assert.deepEqual([seen.google.length, seen.open.length], source === 'google' ? [1, 0] : [0, 1], iso)
    if (source === 'open') assert.equal(seen.open[0].careful, false)
    clear()
    assert.equal(await at(iso, () => meteor.call('images.searchReady', joined, NO_SLATE)), true)
    const { items } = await at(iso, () => meteor.call('images.search', joined, { query: 'lighthouse', ...NO_SLATE }))
    assert.deepEqual([items[0].id, seen.google.length, seen.open[0].careful], ['aic:1', 0, true], iso)
    await at(iso, () => meteor.call('images.use', joined, { id: 'aic:1', ...NO_SLATE }))
    assert.equal(seen.kept[0].careful, true)
    clear()
    await at(iso, () => neverForPupils())
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
  }
})

test('on: the chat card, an agent, a note the agent makes and a presentation ask the museums on both sides', async () => {
  Meteor.settings = { ...KEYS, ...TURNED_ON, public: {} }
  for (const [iso] of LAST_DAY) {
    for (const list of Object.values(seen)) list.length = 0
    await at(iso, async () => {
      await searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' })
      await searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' }, { careful: true })
      await searchPicturesFor({ _id: 'joined', teams: [{ id: 't1', role: 'student' }] }, { query: 'lighthouse' })
      assert.equal((await pictureForNote({ query: 'lighthouse', userId: 'ada' })).credit.license, 'CC0 1.0')
      const deck = await searchPictures({ query: 'lighthouse', limit: 5, strict: true, careful: true, withinMs: 4000 })
      assert.equal(await pictureForDeck({ userId: 'ada', id: deck.items[0].picture.id }), 'https://files.slatebox.test/k.jpg')
    })
    assert.equal(seen.google.length, 0, iso)
    assert.deepEqual(seen.open.map((asked) => [asked.careful, asked.strict]), [[false, false], [true, false], [true, false], [true, true], [true, true]], iso)
    assert.equal(seen.open.at(-1).withinMs, 4000)
    assert.deepEqual(seen.kept.map((kept) => kept.careful), [true, true], iso)
    assert.match(seen.kept[1].name, /^\d{4}\/\d{2}\/presentation_ada_\w+\.jpg$/, 'named as every deck picture is (common/upload-removal.mjs finds them by it)')
  }
})

test('a refusal or an outage is words for the person on both sides, wherever the search was asked from', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  google = () => ({ error: { message: 'This API is no longer available.' } })
  open = () => { throw new PicturesUnavailable(UNAVAILABLE) }
  for (const [iso] of LAST_DAY) {
    await assert.rejects(at(iso, () => searchPictures({ query: 'ship', strict: true })), (error) => error instanceof Meteor.Error && error.error === 'search-failed' && error.reason === UNAVAILABLE)
    await assert.rejects(at(iso, () => searchPictures({ query: 'nudes' })), (error) => error instanceof Meteor.Error && error.error === 'invalid')
  }
  assert.equal(seen.google.filter((url) => /q=nudes/.test(url)).length, 0, 'a refused word reaches nobody, Google neither')
  assert.equal(await pictureForDeck({ userId: 'ada', id: 'aic:0' }), null, 'a presentation goes on without the picture')
})

for (const [name, env] of [['the studio off, as shipped', { SLATEBOX_DESIGN: '' }], ['the museums left out of a studio that is on', { SLATEBOX_DESIGN_PICTURES: '0' }]])
  test(`${name}: a picture search is Google's alone, as it was before the museums, and nothing of theirs is asked for or picked`, async () => {
    Object.assign(process.env, env)
    // no key: no search is offered, and one that is asked for says so
    assert.equal(await meteor.call('images.searchReady', person), false)
    await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'not-configured', reason: 'Picture search is not set up on this server.' })
    for (const pictureSearch of [undefined, { source: 'open' }, { studentsAndAgents: true }]) {
      Meteor.settings = { ...KEYS, public: {}, ...(pictureSearch && { pictureSearch }) }
      clear()
      await at('2026-12-22T00:00:00Z', async () => {
        await neverForPupils()
        for (const userId of ['ada', 'joined']) {
          assert.equal(await meteor.call('images.searchReady', { userId }, NO_SLATE), true)
          const { items, notice } = await meteor.call('images.search', { userId }, { query: 'lighthouse', ...NO_SLATE })
          assert.deepEqual([items[0].link, items[0].id, items[0].credit, notice], ['https://example.org/a.jpg', undefined, undefined, undefined])
        }
        assert.equal((await pictureForNote({ query: 'lighthouse', userId: 'ada' })).credit, null)
        await searchPictures({ query: 'lighthouse', limit: 5, strict: true, careful: true })
        for (const run of [() => meteor.call('images.use', person, { id: 'aic:1' }), () => usePicture({ user: { _id: 'ada' }, id: 'aic:1' }), () => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' })])
          await assert.rejects(run(), { error: 'not-configured' })
        // a failure of Google's is said, not made good from the museums
        const answer = google
        google = () => ({ error: { message: 'Quota.' } })
        await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'search-failed' })
        google = answer
      })
      assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length], [5, 0, 0])
    }
  })
