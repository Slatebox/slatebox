// The picture methods (web/app/server/methods/images.js) run as Meteor runs them, through the change from Google's Custom
// Search to the open collections (server/pictures): Google answers while a server has its keys and it lasts, its failures and
// its end on 2027-01-01 are made good from the open collections, a server may turn the search off, and only a registered
// person searches or picks. Google and the collections are stand-ins; nothing reaches the network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { nothingFound } from '../web/app/imports/api/common/picture-words.mjs'
import { museumPicturesOn } from '../web/app/imports/api/common/design/parts.mjs'
import { PictureRefused, PicturesUnavailable, UNAVAILABLE } from '../web/app/server/pictures/search.mjs'

const RECORD = { id: 'aic:1', title: 'Lighthouse', by: 'Ada Painter', date: '1880', width: 1686, height: 1001, source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', image: 'https://www.artic.edu/iiif/2/x/full/1686,/0/default.jpg', small: 'data:image/webp;base64,AA', license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } }
const seen = { google: [], open: [], kept: [], charged: [], actions: [] }
let google
let open
let meterRefuses
let article = () => null
let left = 60
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('node-fetch', { default: async (url, init) => { seen.google.push(url); return { json: async () => google(init) } } })
meteor.mock('server/pictures/meteor', {
  openPictures: { search: async (asked) => { seen.open.push(asked); return open(asked) }, articles: async (queries) => new Map(queries.map((query) => [query, article(query)])) },
  keepPicture: async ({ userId, id, dryRun, careful, name }) => {
    if (id === 'aic:0') throw new PictureRefused('invalid', 'This picture cannot be used.')
    seen.kept.push({ userId, id, dryRun, careful: careful === true, ...(name && { name: name('jpg') }) })
    return { key: 'k', url: 'https://files.slatebox.test/k.jpg', stored: 'https://files.slatebox.test/k.jpg', width: 1686, height: 1001, credit: { id, license: 'CC0 1.0' } }
  },
  dropPicture: async () => {}, copiesLeft: async () => left,
})
meteor.mock('server/metering/context', {
  runAIAction: async (action, run) => { seen.actions.push(action); return run() },
  fixedUseOpen: async () => !meterRefuses,
  proNeededHere: async () => false,
  chargeFixed: async (entry) => { if (meterRefuses) throw new meteor.Meteor.Error('payment-required', 'Your credits are used up.'); seen.charged.push(entry) },
  chargeMade: async (entry, make, { usable = Boolean } = {}) => {
    if (meterRefuses) throw new meteor.Meteor.Error('payment-required', 'Your credits are used up.')
    const made = await make()
    if (usable(made)) seen.charged.push(entry)
    return made
  },
})
meteor.mock('server/methods/ai/ai-settings', { auxCredential: async () => null })
const { accountBringsPictures, freePicturesOn, googlePicturesFirst, refusePastCopies, searchGoogleThenOwn, googleOrOwnPictureForNote, ownPictureForNote, ownPicturesOpen, pictureForDeck, picturesOpen, searchOwnPictures, searchGoogleImages, searchPictures, pictureForNote, searchPicturesFor, usePicture } = await import('../web/app/server/methods/images.js')
const { Meteor, db } = meteor

// Google's keys alone, as a server has them today; the museums turned on, without keys and with them.
const GOOGLE = { googleImageSearch: { apiKey: 'secret-key', engineKey: 'cx' } }
const MUSEUMS = { pictureSearch: { museums: true } }
const KEYS = { ...GOOGLE, ...MUSEUMS }
const person = { userId: 'ada' }
const at = async (iso, run) => {
  const real = Date.now
  Date.now = () => Date.parse(iso)
  try { return await run() } finally { Date.now = real }
}

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ada' }, { _id: 'guest', isAnonymous: true }, { _id: 'pupil', classroom: { student: true } }, { _id: 'joined', teams: [{ id: 't1', role: 'student' }] }])
  await db.projects.insertOne({ _id: 'class', rootId: 'class', roster: { classId: 'c' } })
  await db.slates.insertMany([{ _id: 's1', shareId: 'in-class', userId: 'tess', projectId: 'class' }, { _id: 's2', shareId: 'plain', userId: 'joined' }, { _id: 's3', shareId: 'adas', userId: 'ada' }])
  for (const list of Object.values(seen)) list.length = 0
  google = () => ({ items: [{ link: 'https://example.org/a.jpg', title: 'A', image: { thumbnailLink: 'https://example.org/t.jpg', width: 9, height: 6 } }], queries: { nextPage: [{}] } })
  open = () => ({ records: [RECORD], more: true, notice: 'Art and older photographs from museums.' })
  meterRefuses = false
  article = () => null
  Meteor.settings = { public: {}, ...MUSEUMS }
  delete process.env.SLATEBOX_PICTURE_SEARCH
  // (the design studio has its own switch: the museums' pictures need none of it)
  process.env.SLATEBOX_DESIGN = ''
  delete process.env.SLATEBOX_DESIGN_PICTURES
})

test('with no key at all, a registered person searches the open collections, counted once, each picture with its license', async () => {
  assert.equal(await meteor.call('images.searchReady', person), true)
  const { items, more, notice } = await meteor.call('images.search', person, { query: 'lighthouse' })
  assert.deepEqual([more, notice], [true, 'Art and older photographs from museums.'])
  assert.deepEqual([items[0].id, items[0].thumbnail, items[0].credit.license, items[0].credit.source], ['aic:1', RECORD.small, 'CC0 1.0', RECORD.source])
  assert.equal(seen.google.length, 0)
  assert.deepEqual(seen.charged.map(({ kind, costMicros, model }) => [kind, costMicros, model]), [['imageSearch', 5000, 'open-pictures']])
  assert.deepEqual(seen.actions, [{ feature: 'image-search', kind: 'imageSearch' }])
})

test('a search that is the museums\' alone leaves one line in the log: how long and how many, never the words', async () => {
  const lines = [], { info } = console
  console.info = (...words) => lines.push(words.join(' '))
  try { await meteor.call('images.search', person, { query: 'lighthouse' }) } finally { console.info = info }
  const said = lines.filter((line) => line.startsWith('Picture search:'))
  assert.equal(said.length, 1)
  assert.match(said[0], /^Picture search: museums \d+ ms, shown: 1$/)
  assert.ok(!lines.some((line) => /lighthouse/i.test(line)))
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
  assert.deepEqual(seen.charged.map(({ model }) => model), ['open-pictures'], 'the search that answered, and only that one')
  // a refusal of the meter is the answer, not a reason to search somewhere else
  meterRefuses = true
  await assert.rejects(at('2026-12-22T00:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' })), { error: 'payment-required' })
  assert.equal(seen.open.length, 1)
})

test('one running server goes over the end of Google\'s search with no restart and no refusal, also when the end falls inside a search', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  const end = Date.parse('2027-01-01T00:00:00Z')
  const sources = []
  for (let ms = end - 5; ms < end + 5; ms += 1) {
    const iso = new Date(ms).toISOString()
    assert.equal(await at(iso, () => meteor.call('images.searchReady', person)), true)
    const { items } = await at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' }))
    sources.push(items[0].id ? 'museums' : 'google')
  }
  assert.deepEqual(sources, [...Array(5).fill('google'), ...Array(5).fill('museums')])
  // the clock passes the end a little later in the search each time: whichever reading is the first after it, there is an answer
  const real = Date.now
  for (let before = 0; before <= 12; before += 1) {
    let readings = 0
    Date.now = () => (readings++ < before ? end - 1 : end)
    try {
      const { items } = await meteor.call('images.search', person, { query: 'lighthouse' })
      assert.equal(items.length, 1, `after ${before} readings`)
    } finally { Date.now = real }
  }
  assert.equal(seen.charged.length, sources.length + 13, 'each counted once')
})

test('Google out of quota, refusing or answering nonsense: the museums answer at once', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  const ways = {
    quota: () => ({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for quota metric \'Queries\' and limit \'Queries per day\'.' } }),
    refused: () => ({ error: { code: 403, message: 'The caller does not have permission' } }),
    nonsense: () => { throw new SyntaxError('Unexpected token < in JSON') },
  }
  for (const [name, way] of Object.entries(ways)) {
    const { asked, shown, charged } = await race({ google: [0, way], museums: [0, 'pictures'] })
    assert.deepEqual([asked, shown, charged], [0, 'museums at 0', ['open-pictures']], name)
  }
})

// One search on a clock this test moves: who answers when, in milliseconds, with 'pictures', 'nothing', 'fails' or a function; null: never.
// → when the museums were asked (null: not at all), what was shown and when, and what was charged
async function race(plan, { page = 0, ...more } = {}) {
  // (here, as the reset before each test also runs before each part of one)
  Meteor.settings = { ...KEYS, public: {} }
  for (const list of Object.values(seen)) list.length = 0
  let now = 0
  let asked = null
  let ended = null
  let museumsEnded = null
  const later = (entry, answers, onEnd) => new Promise((resolve, reject) => {
    onEnd?.(reject)
    if (!entry) return
    const [ms, what] = entry
    const say = () => { try { resolve(typeof what === 'function' ? what() : answers[what]()) } catch (error) { reject(error) } }
    if (ms) setTimeout(say, ms)
    else say()
  })
  const some = google
  google = ({ signal }) => later(plan.google, { pictures: () => some(), nothing: () => ({ queries: {} }), fails: () => { throw new Error('socket hang up') } },
    (reject) => signal.addEventListener('abort', () => { ended = [now, signal.reason]; reject(new Error('The user aborted a request.')) }))
  open = ({ signal }) => { asked = now; return later(plan.museums, { pictures: () => ({ records: [RECORD], more: false }), nothing: () => ({ records: [], more: false }), fails: () => { throw new PicturesUnavailable(UNAVAILABLE) } },
    (reject) => signal?.addEventListener('abort', () => { museumsEnded = [now, signal.reason]; reject(new PicturesUnavailable(UNAVAILABLE)) })) }
  mock.timers.enable({ apis: ['setTimeout'] })
  const real = Date.now
  Date.now = () => Date.parse('2026-12-30T12:00:00Z')
  try {
    let shown = null
    const search = meteor.call('images.search', person, { query: 'lighthouse', page, ...more }).then(
      ({ items }) => { shown = `${items.length ? (items[0].id ? 'museums' : 'google') : 'nothing'} at ${now}` }, (error) => { shown = `${error.error} at ${now}` })
    const settle = async () => { for (let n = 0; n < 12; n += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
    await settle()
    while (!shown && now < 20000) { now += 100; mock.timers.tick(100); await settle() }
    await search
    // whoever comes later changes nothing: not what is shown, not what is charged
    const first = shown
    mock.timers.tick(20000)
    await settle()
    assert.equal(shown, first)
    return { asked, shown, charged: seen.charged.map(({ model }) => model), google: seen.google.length, ended, museumsEnded }
  } finally {
    Date.now = real
    mock.timers.reset()
    google = some
  }
}

test('Google and the museums on one clock: nobody waits long, whoever has pictures first is shown, and it is one search', async (t) => {
  const G = ['google-cse']
  const M = ['open-pictures']
  for (const [name, plan, asked, shown, charged] of [
    ['Google at 1 s: the museums are never asked', { google: [1000, 'pictures'], museums: [0, 'pictures'] }, null, 'google at 1000', G],
    ['Google just before 2.5 s', { google: [2400, 'pictures'], museums: [0, 'pictures'] }, null, 'google at 2400', G],
    ['Google at 3.5 s, the museums at 4 s', { google: [3500, 'pictures'], museums: [1500, 'pictures'] }, 2500, 'google at 3500', G],
    ['Google at 3.5 s, the museums at 3 s', { google: [3500, 'pictures'], museums: [500, 'pictures'] }, 2500, 'museums at 3000', M],
    ['Google at 5.9 s, the museums later still', { google: [5900, 'pictures'], museums: [6000, 'pictures'] }, 2500, 'google at 5900', G],
    ['Google at 5 s, the museums have nothing', { google: [5000, 'pictures'], museums: [500, 'nothing'] }, 2500, 'google at 5000', G],
    ['Google at 5 s, the museums are down', { google: [5000, 'pictures'], museums: [500, 'fails'] }, 2500, 'google at 5000', G],
    ['Google hangs', { google: null, museums: [700, 'pictures'] }, 2500, 'museums at 3200', M],
    ['Google hangs, the museums are slow', { google: null, museums: [5000, 'pictures'] }, 2500, 'museums at 7500', M],
    ['Google hangs, the museums have nothing: said once Google\'s time is over', { google: null, museums: [700, 'nothing'] }, 2500, 'nothing at 6000', []],
    ['Google hangs, the museums are down', { google: null, museums: [700, 'fails'] }, 2500, 'search-failed at 6000', []],
    ['Google fails at 1 s', { google: [1000, 'fails'], museums: [700, 'pictures'] }, 1000, 'museums at 1700', M],
    ['Google fails at 4 s, the museums already asked', { google: [4000, 'fails'], museums: [3000, 'pictures'] }, 2500, 'museums at 5500', M],
    ['Google finds nothing at 1 s: that is the answer', { google: [1000, 'nothing'], museums: [0, 'pictures'] }, null, 'nothing at 1000', []],
    ['both find nothing', { google: [3500, 'nothing'], museums: [2000, 'nothing'] }, 2500, 'nothing at 4500', []],
    ['Google finds nothing at 3.5 s, the museums do', { google: [3500, 'nothing'], museums: [2000, 'pictures'] }, 2500, 'museums at 4500', M],
    ['Google finds nothing at 3.5 s, the museums are down', { google: [3500, 'nothing'], museums: [2000, 'fails'] }, 2500, 'nothing at 4500', []],
    ['both fail', { google: [1000, 'fails'], museums: [500, 'fails'] }, 1000, 'search-failed at 1500', []],
  ]) {
    await t.test(name, async () => {
      const got = await race(plan)
      assert.deepEqual([got.asked, got.shown, got.charged, got.google], [asked, shown, charged, 1])
      assert.ok(seen.open.length <= 1, 'the museums are asked at most once')
    })
  }
})

test('a request to Google is ended once the museums are shown, and after six seconds', async () => {
  assert.deepEqual((await race({ google: null, museums: [500, 'pictures'] })).ended, [3000, 'another had answered'])
  assert.deepEqual((await race({ google: null, museums: [5000, 'pictures'] })).ended, [6000, 'took too long'])
})

test('the museums\' requests are ended once Google\'s pictures are shown, and go on when their own are', async () => {
  assert.deepEqual((await race({ google: [3500, 'pictures'], museums: null })).museumsEnded, [3500, 'another had answered'])
  assert.equal((await race({ google: null, museums: [500, 'pictures'] })).museumsEnded, null, 'what still comes in is kept for the next search')
  assert.equal((await race({ google: [1000, 'pictures'], museums: null })).museumsEnded, null, 'never asked')
})

test('more pictures come from where the shown ones came from', async () => {
  // Google's are shown: its next page, slow or not; only when it fails do the museums go on
  assert.deepEqual(await race({ google: [4000, 'pictures'], museums: [0, 'pictures'] }, { page: 1 }).then(({ asked, shown }) => [asked, shown]), [null, 'google at 4000'])
  assert.deepEqual(await race({ google: [1000, 'fails'], museums: [500, 'pictures'] }, { page: 1 }).then(({ asked, shown }) => [asked, shown]), [1000, 'museums at 1500'])
  // the museums' are shown: Google is not asked
  assert.deepEqual(await race({ google: [0, 'pictures'], museums: [500, 'pictures'] }, { page: 1, open: true }).then(({ asked, shown, google: g }) => [asked, shown, g]), [0, 'museums at 500', 0])
  for (const file of ['stylebar/PicturePanel.jsx', 'slate/StyleBackground.jsx']) assert.match(readFileSync(new URL(`../web/app/imports/ui/components/${file}`, import.meta.url), 'utf8'), /page > 0 && \w+\.items\.some\(\(item\) => item\.id\) && \{ open: true \}/, file)
})

test('a new word whose search fails leaves no pictures of the word before it', () => {
  for (const [file, set] of [['stylebar/PicturePanel.jsx', 'setResults'], ['slate/StyleBackground.jsx', 'setFound']]) {
    const page = readFileSync(new URL(`../web/app/imports/ui/components/${file}`, import.meta.url), 'utf8')
    const search = page.slice(page.indexOf('methods.images.search,'))
    const failed = search.slice(search.indexOf('} catch ('), search.indexOf('} finally {'))
    assert.ok(failed.includes(`if (page === 0) ${set}({ items: [], more: false, page: 0, query: q })`), file)
  }
  const card = readFileSync(new URL('../web/app/imports/ui/components/chat-cards/PicturesCard.jsx', import.meta.url), 'utf8')
  assert.ok(card.includes('if (!page && live.current) setFound({ pictures: [], more: false, page: 0, q })'), 'the chat card')
})

test('a search with nothing found reads as a sentence, with drawing and without', () => {
  assert.equal(nothingFound('plant cell'), 'Nothing found for "plant cell". Try a simpler English word or upload your own picture.')
  assert.equal(nothingFound('plant cell', { draw: true }), 'Nothing found for "plant cell". Try a simpler English word, ask Slatebox to draw it, or upload your own picture.')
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

test('a picture nobody looks at first is one Google holds to be in the public domain; a person who picks sees what they always saw', async () => {
  const asked = () => seen.google.map((url) => new URL(url).searchParams.get('rights'))
  for (const settings of [GOOGLE, KEYS]) await at('2026-12-28T12:00:00Z', async () => {
    Meteor.settings = { public: {}, ...settings }
    clear()
    const note = () => pictureForNote({ query: 'lighthouse', userId: 'ada' })
    const drawing = (free = () => false) => googleOrOwnPictureForNote({ query: 'lighthouse', userId: 'ada', used: new Set(), free })
    assert.equal((await note()).url, 'https://example.org/a.jpg')
    assert.equal((await drawing()).url, 'https://example.org/a.jpg')
    await searchPictures({ query: 'lighthouse', careful: true, withoutOpen: true })
    assert.deepEqual(asked(), ['cc_publicdomain', 'cc_publicdomain', 'cc_publicdomain'])
    // none there: the note is made without one, and nobody pays for it
    const some = google
    google = () => ({ queries: {} })
    clear()
    assert.deepEqual([await note(), await drawing(), seen.charged.length], [null, null, 0])
    google = some
    clear()
    await meteor.call('images.search', person, { query: 'lighthouse' })
    assert.deepEqual(asked(), [null], 'their own search')
  })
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
// The operator's word that lets agents and presentations use the open collections (pictures/choice.mjs).
const TURNED_ON = { pictureSearch: { museums: true, studentsAndAgents: true } }
// No student has searched pictures where the museums' or the design studio is on, whatever studentsAndAgents says
// (classroom/outside-search.mjs): not a student account, nor a class's member with an account of their own, on any slate.
const NO_SLATE = { shareId: null }
const noStudents = () => process.env.SLATEBOX_DESIGN === '1' || museumPicturesOn(process.env, Meteor.settings)
async function neverForPupils() {
  const pupils = [{ _id: 'pupil', classroom: { student: true } }, ...(noStudents() ? [{ _id: 'joined', teams: [{ id: 't1', role: 'student' }] }] : [])]
  for (const pupil of pupils) {
    const who = { userId: pupil._id }
    assert.equal(await meteor.call('images.searchReady', who, NO_SLATE), false)
    assert.equal(await picturesOpen({ userId: pupil._id, shareId: null }), false)
    for (const run of [() => meteor.call('images.search', who, { query: 'lighthouse', ...NO_SLATE }), () => meteor.call('images.use', who, { id: 'aic:1', ...NO_SLATE }), () => searchPicturesFor(pupil, { query: 'lighthouse' }),
      () => searchPicturesFor(pupil, { query: 'lighthouse' }, { careful: true }), () => usePicture({ user: pupil, id: 'aic:1', ...NO_SLATE }), () => usePicture({ user: pupil, id: 'aic:1', ...NO_SLATE, careful: true })]) await assert.rejects(run(), { error: 'classroom_blocked' })
  }
}
const clear = () => { for (const list of Object.values(seen)) list.length = 0 }

test('off, as it is by default: an agent\'s note and a presentation do what they did in 2.70.1, and never reach the open collections', async () => {
  for (const pictureSearch of [undefined, { museums: true, source: 'auto' }, { source: 'open' }, { museums: true, studentsAndAgents: false }, { museums: true, studentsAndAgents: 'true' }]) {
    Meteor.settings = { ...KEYS, public: {}, ...(pictureSearch && { pictureSearch }) }
    clear()
    await at('2026-12-31T23:59:59Z', async () => {
      await neverForPupils()
      // the note keeps the web's own address, with no credit; the deck's search carries its license filter
      assert.deepEqual(await pictureForNote({ query: 'lighthouse', userId: 'ada' }), { url: 'https://example.org/a.jpg', width: 9, height: 6, credit: null })
      await searchPictures({ query: 'lighthouse', limit: 5, filter: '&rights=cc_publicdomain|cc_attribute', strict: true, careful: true, withinMs: 4000 })
    })
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length], [2, 0, 0])
    assert.match(seen.google[0], /&num=1&safe=ACTIVE&/)
    assert.match(seen.google[1], /&num=5&safe=ACTIVE&.*&rights=cc_publicdomain%7Ccc_attribute$/)
    // Google's end is theirs too: no search, nothing charged, and no collection in its place
    clear()
    for (const iso of ['2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z']) await at(iso, async () => {
      await neverForPupils()
      await assert.rejects(pictureForNote({ query: 'lighthouse', userId: 'ada' }), { error: 'not-configured' })
      await assert.rejects(searchPictures({ query: 'lighthouse', strict: true, careful: true }), { error: 'not-configured', reason: /Upload a picture instead/ })
      assert.equal(await meteor.call('images.searchReady', person), true, 'everybody else has the open collections')
    })
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
  }
  // a Google failure is not made good from the collections for them either
  Meteor.settings = { ...KEYS, public: {} }
  google = () => ({ error: { message: 'Quota.' } })
  await at('2026-12-22T00:00:00Z', async () => {
    await assert.rejects(pictureForNote({ query: 'lighthouse', userId: 'ada' }))
  })
  assert.equal(seen.open.length, 0)
})

test('the agent that draws is offered pictures exactly where a note of its could get one, on both sides', async () => {
  const offered = (userId = 'ada') => picturesOpen({ userId, shareId: 'adas' })
  const gets = () => pictureForNote({ query: 'lighthouse', userId: 'ada' }).then(Boolean, () => false)
  for (const studio of ['1', '0']) for (const keys of [KEYS, GOOGLE, {}]) for (const pictureSearch of [undefined, { source: 'off' }, { source: 'open' }, TURNED_ON.pictureSearch, { ...TURNED_ON.pictureSearch, source: 'off' }]) {
    process.env.SLATEBOX_DESIGN = studio
    Meteor.settings = { ...keys, public: {}, ...(pictureSearch && { pictureSearch }) }
    for (const [iso] of LAST_DAY) await at(iso, async () => {
      const can = await gets()
      clear()
      assert.equal(await offered(), can, JSON.stringify({ studio, ...Meteor.settings, iso }))
      assert.equal(await offered('pupil'), false, 'a student account\'s words go to no outside search')
      assert.equal(await offered('joined'), !noStudents() && can, 'a class\'s member has what they had before the studio and the museums, and nothing with either on')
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

test('a drawing is offered pictures only from where its notes would get them, on either side', async () => {
  const AFTER = '2027-01-01T00:00:00Z', BEFORE = '2026-12-31T23:00:00Z', ON = { pictureSearch: { museums: true, studentsAndAgents: true } }
  const can = (settings, when = BEFORE, who = { userId: 'ada', shareId: 's-new' }) => at(when, () => { Meteor.settings = { public: {}, ...settings }; return picturesOpen(who) })
  assert.deepEqual([await can(KEYS), await can(KEYS, AFTER)], [true, false], 'Google\'s, until it ends')
  assert.deepEqual([await can({}), await can({}, AFTER)], [false, false], 'no keys: the open collections are not for agents here')
  assert.deepEqual([await can(ON), await can(ON, AFTER), await can({ ...KEYS, ...ON }, AFTER)], [true, true, true], 'turned on for agents')
  assert.equal(await can({ ...KEYS, pictureSearch: { source: 'off' } }), false)
  assert.equal(await can({ ...KEYS, ...ON }, BEFORE, { userId: 'pupil', shareId: 's-new' }), false)
  assert.equal(await can({ ...KEYS, ...ON }, BEFORE, { userId: 'joined', shareId: 'in-class' }), false)
  meterRefuses = true
  assert.deepEqual([await can(KEYS), await can(ON)], [false, false])
  assert.deepEqual([seen.google.length, seen.open.length, seen.charged.length], [0, 0, 0], 'only asked: nothing searched or counted')
})

test('a guest has no picture from the open collections, also where nothing is counted and agents have them', async () => {
  const guest = { userId: 'guest', shareId: 'plain' }
  for (const settings of [MUSEUMS, TURNED_ON, { ...KEYS, ...TURNED_ON }]) for (const [iso] of LAST_DAY) {
    Meteor.settings = { public: {}, ...settings }
    await at(iso, async () => assert.deepEqual([await ownPicturesOpen(guest), await picturesOpen(guest), await picturesOpen({ shareId: 'plain' }), await googlePicturesFirst(guest)], [false, false, false, false], iso))
  }
  assert.equal(await at('2027-01-01T00:00:00Z', () => picturesOpen({ userId: 'ada', shareId: 's-new' })), true, 'a person\'s stay')
})

test('a guest\'s drawing asks Google for no picture either, where nothing is counted', async () => {
  for (const settings of [GOOGLE, KEYS]) {
    Meteor.settings = { public: {}, ...settings }
    await at('2026-12-28T12:00:00Z', async () => {
      assert.deepEqual([await picturesOpen({ userId: 'guest', shareId: 'plain' }), await picturesOpen({ shareId: 'plain' })], [false, false])
      assert.equal(await picturesOpen({ userId: 'ada', shareId: 's-new' }), true, 'a person\'s stay')
    })
  }
})

test('"More pictures" from what is here needs no allowance; where a collection has to be asked, or for a first page, it does', async () => {
  Meteor.settings = { public: {}, ...MUSEUMS }
  meterRefuses = true
  let all = true
  open = ({ here }) => (here ? (all ? { records: [{ ...RECORD, small: 'data:image/webp;base64,AA' }], more: false, asked: false } : null) : { records: [RECORD], more: false })
  const ways = [(page) => meteor.call('images.search', person, { query: 'lighthouse', page, open: true }), (page) => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse', page })]
  for (const more of ways) {
    all = true
    assert.equal((await more(1)).items.length, 1)
    await assert.rejects(more(0), { error: 'payment-required' })
    all = false
    await assert.rejects(more(1), { error: 'payment-required' })
  }
  assert.deepEqual([seen.charged.length, seen.open.filter(({ here }) => here).length], [0, 4])
  // who may not search has none this way either
  all = true
  await assert.rejects(meteor.call('images.search', { userId: 'guest' }, { query: 'lighthouse', page: 1, open: true }), { error: 'register' })
  await assert.rejects(searchPicturesFor({ _id: 'pupil' }, { query: 'lighthouse', page: 1 }))
  // Google's own pages are asked of Google
  Meteor.settings = { public: {}, ...KEYS }
  await at('2026-12-28T12:00:00Z', () => assert.rejects(meteor.call('images.search', person, { query: 'lighthouse', page: 1 }), { error: 'payment-required' }))
  assert.equal(seen.open.filter(({ here }) => here).length, 4)
})

test('a search that asks no collection costs nothing; one that asks Google does, whoever answers', async () => {
  Meteor.settings = { public: {}, ...MUSEUMS }
  open = ({ page }) => ({ records: [RECORD], more: true, ...(page && { asked: false }) })
  const more = (page) => meteor.call('images.search', person, { query: 'lighthouse', page, open: true })
  assert.equal((await more(0)).items.length, 1)
  assert.equal(seen.charged.length, 1)
  assert.equal((await more(1)).items.length, 1)
  assert.equal(seen.charged.length, 1, '"More pictures" from what is here')
  Meteor.settings = { public: {}, ...KEYS }
  google = () => ({ error: { message: 'Quota exceeded' } })
  open = () => ({ records: [RECORD], more: false, asked: false })
  await at('2026-12-28T12:00:00Z', () => meteor.call('images.search', person, { query: 'lighthouse' }))
  assert.deepEqual([seen.google.length, seen.charged.length], [1, 2])
})

test('Google\'s end on a server with neither switch: a sentence for whoever still asks, and Google is not asked', async () => {
  Meteor.settings = { public: {}, ...GOOGLE }
  for (const iso of ['2027-01-01T00:00:00Z', '2027-03-01T00:00:00Z']) await at(iso, async () => {
    assert.equal(await meteor.call('images.searchReady', person), false, 'the box is gone from a page opened then')
    for (const run of [() => meteor.call('images.search', person, { query: 'ship' }), () => pictureForNote({ query: 'ship', userId: 'ada' })])
      await assert.rejects(run(), (error) => error instanceof Meteor.Error && error.error === 'not-configured' && /^[A-Z][^{}]*\.$/.test(error.reason))
  })
  assert.deepEqual([seen.google.length, seen.open.length, seen.charged.length], [0, 0, 0])
})

test('what a registered person asks for in the app: the open collections, careful and free, also where they are off for agents', async () => {
  const LAST = ['2026-12-31T23:00:00Z', '2027-01-01T00:00:00Z']
  for (const iso of LAST) for (const settings of [MUSEUMS, KEYS, { ...KEYS, pictureSearch: { museums: true, studentsAndAgents: false } }]) {
    Meteor.settings = { public: {}, ...settings }; clear(); meterRefuses = true
    await at(iso, async () => {
      assert.equal(await ownPicturesOpen({ userId: 'ada', shareId: 's-new' }), true)
      const used = new Set(), picture = await ownPictureForNote({ query: 'lighthouse', userId: 'ada', used })
      assert.deepEqual([picture.url, picture.credit.license], ['https://files.slatebox.test/k.jpg', 'CC0 1.0'])
      assert.equal(await ownPictureForNote({ query: 'lighthouse', userId: 'ada', used }), null, 'never the same picture twice')
      assert.equal((await searchOwnPictures({ query: 'lighthouse' })).items[0].picture.id, 'aic:1')
    })
    assert.ok(seen.open.every((asked) => asked.careful && asked.strict)); assert.ok(seen.kept.every((kept) => kept.careful))
    assert.deepEqual([seen.google.length, seen.charged.length, seen.actions.length], [0, 0, 0], 'no Google, nothing counted, whoever has nothing left')
  }
  // not a guest, a student, a class's member, someone unknown, or where the search is off
  const open_ = (userId, shareId = 's-new') => ownPicturesOpen({ userId, shareId })
  assert.deepEqual([await open_('guest'), await open_('pupil'), await open_('joined'), await open_('joined', 'in-class'), await open_(null), await open_('nobody')], Array(6).fill(false))
  assert.deepEqual([await accountBringsPictures({ userId: 'guest', shareId: 'plain' }), await accountBringsPictures({ userId: 'guest', shareId: 'in-class' }), await accountBringsPictures({ userId: 'ada', shareId: 'plain' })], [true, false, false])
  Meteor.settings = { public: {}, pictureSearch: { source: 'off' } }
  assert.deepEqual([await open_('ada'), await accountBringsPictures({ userId: 'guest', shareId: 'plain' })], [false, false])
  // a label is not enough: the picture's own title names the thing, one of it or many
  Meteor.settings = { public: {}, ...MUSEUMS }
  for (const [title, taken] of [['Plate', 0], ['The Lighthouses at Two Lights', 1], ['Light and House', 0]]) {
    open = () => ({ records: [{ ...RECORD, title, labels: ['lighthouse'] }], more: false })
    assert.equal((await searchOwnPictures({ query: 'a lighthouse' })).items.length, taken, title)
  }
  // words that are not offered are not sent
  Meteor.settings = { public: {} }; clear()
  assert.deepEqual((await searchOwnPictures({ query: 'nude' })).items, []); assert.equal(seen.open.length, 0)
})

test('the article\'s own picture comes first, the museums\' beside it, asked at once, and no picture twice', async () => {
  const WIKI = { ...RECORD, id: 'wiki:7', title: 'Lighthouse', source: 'Wikimedia Commons' }
  article = (query) => (query === 'lighthouse' ? WIKI : null); open = () => ({ records: [{ ...RECORD, title: 'The Lighthouse' }], more: false })
  const ids = async (page) => { const { items, queries } = await searchOwnPictures({ query: 'lighthouse', page }); return [items.map((item) => item.picture.id), queries.nextPage.length] }
  assert.deepEqual([await ids(0), await ids(1)], [[['wiki:7', 'aic:1'], 0], [['aic:1'], 0]]); assert.deepEqual(seen.open.map(({ page }) => page), [0, 1])
  const used = new Set(), take = async (query) => { await ownPictureForNote({ query, userId: 'ada', used }); return seen.kept.at(-1)?.id }
  assert.deepEqual([await take('lighthouse'), await take('lighthouse')], ['wiki:7', 'aic:1'])
  assert.equal(await ownPictureForNote({ query: 'lighthouse', userId: 'ada', used }), null)
  assert.deepEqual([seen.google.length, seen.charged.length], [0, 0])
})

test('Google first only without an Openverse application, for who has it today; when it refuses, the free ones and no charge', async () => {
  const who = { userId: 'ada', shareId: 's-new' }, first = (settings) => { Meteor.settings = { public: {}, ...settings }; return googlePicturesFirst(who) }
  const KEY = { pictureSearch: { museums: true, openverse: { clientId: 'a', clientSecret: 'b' } } }
  await at('2026-12-31T23:00:00Z', async () => {
    assert.deepEqual([await first(KEYS), await first({ ...KEYS, ...KEY }), await first(MUSEUMS), await first({ ...KEYS, pictureSearch: { source: 'open' } })], [true, false, false, false])
    meterRefuses = true; assert.equal(await first(KEYS), false, 'nothing left: straight to the free ones'); meterRefuses = false
    Meteor.settings = { public: {}, ...KEYS }; open = () => ({ records: [{ ...RECORD, title: 'The Lighthouse' }], more: false })
    assert.equal((await searchGoogleThenOwn({ query: 'lighthouse', limit: 5 })).items[0].link, 'https://example.org/a.jpg'); assert.equal(seen.charged.length, 1)
    for (const answer of [() => ({ items: [] }), () => ({ error: { message: 'Quota exceeded' } }), () => { throw new Error('no connection') }]) {
      clear(); google = answer
      assert.equal((await searchGoogleThenOwn({ query: 'lighthouse', limit: 5 })).items[0].picture.id, 'aic:1'); assert.deepEqual([seen.google.length, seen.charged.length], [1, 0])
    }
  })
  await at('2027-01-01T00:00:00Z', async () => assert.equal(await first(KEYS), false))
})

test('with neither switch on, everything is as it was: Google alone while it lasts, however slow or broken, and no other picture anywhere', async () => {
  const who = { userId: 'ada', shareId: 's-new' }
  for (const more of [{}, { pictureSearch: {} }, { pictureSearch: { source: 'auto', museums: false, wikipedia: false } }, { pictureSearch: { studentsAndAgents: true, openverse: { clientId: 'a', clientSecret: 'b' } } }, { pictureSearch: { museums: 'true', wikipedia: 1 } }]) {
    clear(); meterRefuses = false; article = () => ({ ...RECORD, id: 'wiki:7' }); google = () => ({ items: [{ link: 'https://example.org/a.jpg', image: {} }] })
    Meteor.settings = { public: {}, ...GOOGLE, ...more }
    await at('2026-12-28T12:00:00Z', async () => {
      assert.equal(await meteor.call('images.searchReady', person), true)
      assert.equal((await meteor.call('images.search', person, { query: 'lighthouse' })).items[0].link, 'https://example.org/a.jpg')
      assert.equal((await meteor.call('images.search', person, { query: 'the red lighthouse near the old harbor' })).items.length, 1, 'as many words as ever')
      google = () => { throw new Error('socket hang up') }
      await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'search-failed' })
      for (const run of [() => meteor.call('images.search', person, { query: 'lighthouse', open: true }), () => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' }), () => meteor.call('images.use', person, { id: 'aic:1' }), () => usePicture({ user: { _id: 'ada' }, id: 'aic:1', careful: true })]) await assert.rejects(run(), { error: 'not-configured' })
      assert.deepEqual([await ownPicturesOpen(who), await googlePicturesFirst(who), await picturesOpen(who), await accountBringsPictures({ userId: 'guest', shareId: 'plain' }), freePicturesOn()], [false, false, true, false, false])
    })
    assert.deepEqual([seen.open.length, seen.kept.length], [0, 0], JSON.stringify(more))
    // no keys, or Google's end: no picture search, as on a server without one
    for (const [settings, iso] of [[{ ...more }, '2026-12-28T12:00:00Z'], [{ ...GOOGLE, ...more }, '2027-01-01T00:00:00Z']]) { Meteor.settings = { public: {}, ...settings }; assert.equal(await at(iso, () => meteor.call('images.searchReady', person)), false) }
  }
  Meteor.settings = { public: {} }; process.env.SLATEBOX_PICTURE_SEARCH = 'on'; assert.equal(await meteor.call('images.searchReady', person), true, 'the container\'s own switch'); delete process.env.SLATEBOX_PICTURE_SEARCH
})

test('Wikipedia\'s switch is its own: with it alone a drawing has article pictures, the museums are asked for nothing, and the panel is as it was', async () => {
  Meteor.settings = { public: {}, pictureSearch: { wikipedia: true } }; clear(); article = () => ({ ...RECORD, id: 'wiki:7' })
  assert.equal(await ownPicturesOpen({ userId: 'ada', shareId: 's-new' }), true); assert.equal(await meteor.call('images.searchReady', person), false)
  assert.deepEqual((await searchOwnPictures({ query: 'lighthouse' })).items.map((item) => item.picture.id), ['wiki:7']); assert.equal(seen.open.length, 0)
  article = () => null; assert.equal(await ownPictureForNote({ query: 'lighthouse', userId: 'ada' }), null)
})

test('Google first, then the free ones: two lookups, four seconds together, and names and sentences go to neither', async () => {
  Meteor.settings = { public: {}, ...KEYS }; clear(); open = () => ({ records: [{ ...RECORD, title: 'The Lighthouse' }], more: false })
  await at('2026-12-28T12:00:00Z', async () => {
    const one = (query, free = () => true) => googleOrOwnPictureForNote({ query, userId: 'ada', used: new Set(), free })
    assert.deepEqual(await one('lighthouse'), { url: 'https://example.org/a.jpg', width: 9, height: 6, credit: null }); assert.equal(seen.open.length, 0)
    google = () => { throw new Error('quota') }
    assert.equal((await one('lighthouse')).url, 'https://files.slatebox.test/k.jpg'); assert.ok(seen.open[0].withinMs <= 4000)
    assert.equal(await one('lighthouse', () => false), null, 'no more free ones in this drawing')
    clear()
    for (const query of ['Maria Lopez', 'our plan for the merger', 'Maria', 'maria lopez', 'BOB', 'maria-lopez', 'our ceo bob', 'dr lopez', 'Señora Ruiz', 'mark']) { assert.equal(await one(query), null, query); assert.deepEqual((await searchGoogleThenOwn({ query, limit: 5 })).items, []); assert.deepEqual((await searchOwnPictures({ query })).items, []) }
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length], [0, 0, 0])
    // what is only called like somebody still goes
    for (const query of ['rose', 'joshua tree', 'maya temple', 'mona lisa', 'noah\'s ark', 'great white shark']) { clear(); await one(query); assert.equal(seen.open.length, 1, query) }
  })
})

test('a found background: refused a student\'s account and a class\'s member, whatever slate the page says, or none', async () => {
  Meteor.settings = { public: {}, ...MUSEUMS }
  for (const userId of ['pupil', 'joined']) for (const shareId of [undefined, null, 'plain', 'in-class'])
    await assert.rejects(meteor.call('images.use', { userId }, { id: 'aic:1', shareId }), { error: 'classroom_blocked' }, `${userId} ${shareId}`)
  assert.equal(seen.kept.length, 0)
})

test('off: an agent has no pictures.search and can add no picture by its id, on either side', async () => {
  Meteor.settings = { ...KEYS, public: {} }
  for (const [iso] of LAST_DAY) await at(iso, async () => {
    await neverForPupils()
    for (const run of [() => searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' }, { careful: true }), () => usePicture({ user: { _id: 'ada' }, id: 'aic:1', careful: true })]) {
      await assert.rejects(run(), { error: 'not-configured', reason: /not turned on for agents/ })
    }
  })
  assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
})

test('a student account, and a class\'s member, have no picture search from any source, whatever the operator turned on', async () => {
  for (const more of [MUSEUMS, TURNED_ON, { pictureSearch: { source: 'open' } }]) for (const [iso] of LAST_DAY) {
    Meteor.settings = { ...KEYS, public: {}, ...more }
    clear()
    await at(iso, async () => {
      for (const [userId, shareId] of [['pupil', 'plain'], ['joined', 'in-class'], ['joined', 'plain'], ['joined', null], ['joined', undefined]]) {
        assert.equal(await meteor.call('images.searchReady', { userId }, { shareId }), false)
        for (const run of [() => meteor.call('images.search', { userId }, { query: 'lighthouse', shareId }), () => meteor.call('images.use', { userId }, { id: 'aic:1', shareId }),
          () => searchPicturesFor({ _id: userId }, { query: 'lighthouse', shareId }), () => usePicture({ user: { _id: userId }, id: 'aic:1', shareId })]) await assert.rejects(run(), { error: 'classroom_blocked' })
      }
    })
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length, seen.actions.length], [0, 0, 0, 0, 0])
  }
})

test('a search that fails or finds nothing costs nothing, from either source; one that finds something is counted once', async () => {
  const EMPTY = { google: () => ({ items: undefined, queries: {} }), open: () => ({ records: [], more: false }) }
  for (const [iso, source] of LAST_DAY) {
    Meteor.settings = { ...KEYS, public: {} }
    clear()
    google = EMPTY.google
    open = EMPTY.open
    assert.deepEqual((await at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' }))).items, [])
    google = () => ({ error: { message: 'Quota.' } })
    open = () => { throw new PicturesUnavailable(UNAVAILABLE) }
    await assert.rejects(at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' })), { error: 'search-failed' })
    assert.equal(seen.charged.length, 0, iso)
    google = () => ({ items: [{ link: 'https://example.org/a.jpg', image: {} }] })
    open = () => ({ records: [RECORD], more: true })
    await at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' }))
    assert.deepEqual(seen.charged.map(({ model }) => model), [source === 'google' ? 'google-cse' : 'open-pictures'], iso)
  }
})

test('on: the panel moves from Google to the museums by itself', async () => {
  Meteor.settings = { ...KEYS, ...TURNED_ON, public: {} }
  for (const [iso, source] of LAST_DAY) {
    clear()
    await at(iso, () => meteor.call('images.search', person, { query: 'lighthouse' }))
    assert.deepEqual([seen.google.length, seen.open.length], source === 'google' ? [1, 0] : [0, 1], iso)
    if (source === 'open') assert.equal(seen.open[0].careful, false)
    clear()
    await at(iso, () => neverForPupils())
    assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length, seen.charged.length], [0, 0, 0, 0])
  }
})

test('from January 1 no request reaches Google, with its keys still set, whoever asks and by whichever way', async () => {
  for (const pictureSearch of [undefined, { museums: true, source: 'auto' }, { source: 'open' }, { museums: true, source: 'off' }, { museums: true, studentsAndAgents: true }]) for (const iso of ['2027-01-01T00:00:00Z', '2027-03-01T00:00:00Z']) {
    Meteor.settings = { ...KEYS, public: {}, ...(pictureSearch && { pictureSearch }) }
    clear()
    await at(iso, async () => {
      const said = await Promise.all([
        () => meteor.call('images.search', person, { query: 'ship' }), () => searchPicturesFor({ _id: 'ada' }, { query: 'ship' }), () => searchPicturesFor({ _id: 'ada' }, { query: 'ship' }, { careful: true }),
        () => pictureForNote({ query: 'ship', userId: 'ada' }), () => searchPictures({ query: 'ship', limit: 5, strict: true, careful: true }), () => searchGoogleImages({ query: 'ship' }),
      ].map((run) => run().then(() => null, (error) => error)))
      // an answer from the collections, or a sentence for the person
      for (const error of said) if (error) assert.ok(error instanceof Meteor.Error && /^[A-Z][^{}]*\.$/.test(error.reason), String(error.reason))
      if (pictureSearch?.source !== 'off') assert.equal(said[0], null)
    })
    assert.equal(seen.google.length, 0, JSON.stringify([pictureSearch, iso]))
  }
})

test('on: the chat card, an agent, a note the agent makes and a presentation ask the museums on both sides', async () => {
  Meteor.settings = { ...KEYS, ...TURNED_ON, public: {} }
  for (const [iso] of LAST_DAY) {
    for (const list of Object.values(seen)) list.length = 0
    await at(iso, async () => {
      await searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse' })
      await searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse', shareId: 'adas' }, { careful: true })
      assert.equal((await pictureForNote({ query: 'lighthouse', userId: 'ada' })).credit.license, 'CC0 1.0')
      const deck = await searchPictures({ query: 'lighthouse', limit: 5, strict: true, careful: true, withinMs: 4000 })
      assert.equal(await pictureForDeck({ userId: 'ada', id: deck.items[0].picture.id }), 'https://files.slatebox.test/k.jpg')
    })
    assert.equal(seen.google.length, 0, iso)
    assert.deepEqual(seen.open.map((asked) => [asked.careful, asked.strict]), [[false, false], [true, false], [true, true], [true, true]], iso)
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

// (a class's member with an account of their own searches Google as before with the studio off, and not at all with it on)
for (const [name, env, studio, own] of [['the museums\' switch off, as shipped', {}, false, GOOGLE], ['a studio that is on, and the museums\' switch off', { SLATEBOX_DESIGN: '1' }, true, GOOGLE], ['the museums left out by hand, whatever else is said', { SLATEBOX_DESIGN_PICTURES: '0' }, false, KEYS]])
  test(`${name}: a picture search is Google's alone, as it was before the museums, and nothing of theirs is asked for or picked`, async () => {
    Object.assign(process.env, env)
    Meteor.settings = { public: {}, ...own, googleImageSearch: undefined }
    // no key: no search is offered, and one that is asked for says so
    assert.equal(await meteor.call('images.searchReady', person), false)
    await assert.rejects(meteor.call('images.search', person, { query: 'lighthouse' }), { error: 'not-configured', reason: 'Picture search is not set up on this server.' })
    for (const pictureSearch of [undefined, { studentsAndAgents: true }]) {
      Meteor.settings = { ...own, public: {}, ...(pictureSearch && { pictureSearch: { ...own.pictureSearch, ...pictureSearch } }) }
      clear()
      await at('2026-12-22T00:00:00Z', async () => {
        await neverForPupils()
        for (const userId of ['ada', ...(studio ? [] : ['joined'])]) {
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
      assert.deepEqual([seen.google.length, seen.open.length, seen.kept.length], [studio ? 4 : 5, 0, 0])
    }
  })

test("no answer with a museum's picture gives a browser an address of the museum's to load, only the page to read about it", async () => {
  Meteor.settings = { ...TURNED_ON, public: {} }
  // every text in an answer that names the museum's site, by where it stands
  const names = (value, at = '') => (typeof value === 'string' ? (/artic\.edu/.test(value) ? [at] : []) : Object.entries(value ?? {}).flatMap(([key, one]) => names(one, `${at}.${key}`)))
  assert.deepEqual(names(RECORD).sort(), ['.image', '.page'], 'the stand-in has both')
  for (const [way, answer] of [
    ['the panel and the background', await meteor.call('images.search', person, { query: 'lighthouse' })],
    ['the chat and an agent', await searchPicturesFor({ _id: 'ada' }, { query: 'lighthouse', shareId: 'adas' })],
    ['a picked picture', await meteor.call('images.use', person, { id: 'aic:1' })],
    ["an agent's note", await pictureForNote({ query: 'lighthouse', userId: 'ada' })],
    ["a person's own drawing", await ownPictureForNote({ query: 'lighthouse', userId: 'ada' })],
  ]) {
    assert.ok(answer, way)
    assert.deepEqual(names(answer).filter((at) => !/\.credit\.page$/.test(at)), [], way)
  }
})
